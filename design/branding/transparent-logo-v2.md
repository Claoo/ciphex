# Transparent web logo v2

User explicitly requested removal of the black frame and a transparent background.
Mode: built-in image_gen, edit / background-extraction, transparent_background=true.
Input: `design/branding/ciphex-logo-approved-relic-v1.png`.
Output: `ranked/public/ciphex-logo-relic-transparent-v2.png`.
Original retained; this generated cutout is not claimed to be pixel-identical.

Prompt:

> Use case: background-extraction. Edit target: the attached approved cipheX metallic sci-fi logo. Remove ONLY the near-black navy background and make it truly transparent alpha, including empty openings inside and between the letters. Preserve the existing logo design with maximum fidelity: C made of three luminous emerald components, metallic carved iphe with teal and gold highlights, X made of four separate gold components. Preserve exact letter shapes, spacing, proportions, alignment, colors and texture; do not redesign, retype, add a frame, add a badge, or add a shadow rectangle. Keep the whole logo uncropped in the same wide approximately 2.5:1 composition. Preserve dark metallic faces as solid material, remove only background negative space. Deliver a clean RGBA transparent PNG for a website header; no checkerboard baked into pixels.

Validation: 1983×793 Format32bppArgb; corner alpha=0, 4491 fully transparent samples
on a16px grid. Local8820 desktop/mobile390 header checked visually; computed
background rgba(0,0,0,0), border0, shadow none; no console errors. Public server
and proxy allowlist tests passed for the new asset. No production deployment.
