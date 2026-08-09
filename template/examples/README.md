# Template Example Files

These files let generated template projects run without first selecting external inputs.

- `firmware.bin`: generic firmware payload for hash, MAC, CRC, RSA, and ECC examples.
- `boot.bin` and `app.bin`: demonstration inputs for the Boot + App package template.
- `aes_input.bin`: 64-byte block-aligned payload for AES templates.
- `rsa_private.pem` and `rsa_public.pem`: matching 2048-bit RSA test keys.

The key pair is public test material committed with the application. Never use it to sign or verify production firmware.
