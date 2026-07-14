use crate::model::{Workflow, WorkflowError, WorkflowNode};
use std::collections::HashMap;

pub(crate) fn param<'a>(node: &'a WorkflowNode, key: &str) -> Option<&'a str> {
    node.params
        .get(key)
        .map(String::as_str)
        .filter(|v| !v.trim().is_empty())
}

pub(crate) fn required_param(node: &WorkflowNode, key: &str) -> Result<String, WorkflowError> {
    param(node, key)
        .map(ToOwned::to_owned)
        .ok_or_else(|| WorkflowError::Message(format!("{} requires {}", node.label, key)))
}

pub(crate) fn merge_uses_file2_first(node: &WorkflowNode) -> bool {
    matches!(
        param(node, "order").unwrap_or("file1,file2"),
        "file2,file1" | "file2-first" | "2,1"
    )
}

pub(crate) fn validate_edge_directions(workflow: &Workflow) -> Result<(), WorkflowError> {
    let nodes_by_id: HashMap<&str, &WorkflowNode> = workflow
        .nodes
        .iter()
        .map(|node| (node.id.as_str(), node))
        .collect();

    for edge in &workflow.edges {
        let Some(source) = nodes_by_id.get(edge.source.as_str()) else {
            continue;
        };
        let Some(target) = nodes_by_id.get(edge.target.as_str()) else {
            continue;
        };

        if source.kind == "output" {
            return Err(WorkflowError::Message(format!(
                "{} cannot connect to downstream steps.",
                source.label
            )));
        }
        if target.kind == "input" {
            return Err(WorkflowError::Message(format!(
                "{} cannot receive incoming connections.",
                target.label
            )));
        }
    }

    Ok(())
}

pub(crate) fn workflow_order_with_priority(
    workflow: &Workflow,
    prioritize_output_steps: bool,
) -> Result<Vec<&WorkflowNode>, WorkflowError> {
    let mut incoming: HashMap<&str, usize> = HashMap::new();
    let mut outgoing: HashMap<&str, Vec<&str>> = HashMap::new();
    let nodes_by_id: HashMap<&str, &WorkflowNode> = workflow
        .nodes
        .iter()
        .map(|node| (node.id.as_str(), node))
        .collect();

    for node in &workflow.nodes {
        incoming.insert(node.id.as_str(), 0);
    }

    for edge in &workflow.edges {
        if !nodes_by_id.contains_key(edge.source.as_str())
            || !nodes_by_id.contains_key(edge.target.as_str())
        {
            continue;
        }
        outgoing
            .entry(edge.source.as_str())
            .or_default()
            .push(edge.target.as_str());
        *incoming.entry(edge.target.as_str()).or_default() += 1;
    }

    let mut ready: Vec<&str> = workflow
        .nodes
        .iter()
        .filter(|node| incoming.get(node.id.as_str()).copied().unwrap_or(0) == 0)
        .map(|node| node.id.as_str())
        .collect();
    let mut ordered = Vec::new();

    while !ready.is_empty() {
        let next_index = if prioritize_output_steps {
            ready
                .iter()
                .position(|node_id| {
                    nodes_by_id
                        .get(node_id)
                        .map(|node| node.kind == "output")
                        .unwrap_or(false)
                })
                .unwrap_or(0)
        } else {
            0
        };
        let node_id = ready.remove(next_index);
        let node = nodes_by_id
            .get(node_id)
            .ok_or_else(|| WorkflowError::Message(format!("Missing node {}", node_id)))?;
        ordered.push(*node);

        if let Some(targets) = outgoing.get(node_id) {
            for target in targets {
                if let Some(count) = incoming.get_mut(target) {
                    *count -= 1;
                    if *count == 0 {
                        ready.push(target);
                    }
                }
            }
        }
    }

    if ordered.len() != workflow.nodes.len() {
        return Err(WorkflowError::Message(
            "Workflow contains a cycle or disconnected edge state".to_string(),
        ));
    }

    Ok(ordered)
}

pub(crate) fn workflow_order(workflow: &Workflow) -> Result<Vec<&WorkflowNode>, WorkflowError> {
    workflow_order_with_priority(workflow, false)
}
