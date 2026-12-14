# B1 patient retrofit — acceptance contract

## Approved appearance
Patient 01 Retrofit V2, as reviewed in `d062c3b1_patient_retrofit_v2_autoload.html`, is appearance-approved. Keep the approved face, anatomy, asymmetric gray mutant arm, three-digit hand, human wrist ID bracelet, teal gown and Classic 64 visual language. This is not animation or gameplay approval.

Source asset: Mesh-Base, Low Poly Male Base - Slender, CC BY 4.0. Preserve source and modification attribution as embedded in the V2 GLB.

## Behavioral continuity
Retain the existing B1 encounter and progression without changing dialogue, sounds, trigger routes, motion timing, psychic attacks, head/eye growth, fatal sequence, face-down persistent remains or B2 elevator access. Adapt new model to the established animation/encounter contract, not vice versa. Use `patient_fatal_d048_voice_v2.js` and approved B1 integration as the reference; the earlier `d048_v5.html` references the earlier fatal module and is not a reason to discard later voice changes.

## Hospital gown rear-opening requirement
The V2 gown body is currently a static closed circumferential mesh (10 rows by 28 vertices, 504 triangles). It has no skinned joints in the exported V2 GLB. The original encounter implements a duplicated rear seam in its old gown geometry; adapt that principle to the new mesh.
- Construct actual independent rear panel edges, with a small overlap and appropriate ties. No triangles bridging the intended opening.
- Keep gown modestly closed during idle, locomotion and encounter poses. No premature exposure or body clipping.
- During the approved forward collapse, separate the panels progressively, maintaining each hem and believable fabric folds. Settle with the intended comedic rear reveal as part of the face-down remains. No alpha mask, newly appearing hole or sudden removal of fabric.
- Use pelvis/body skinning plus panel-specific deformation controls; keep anatomy continuous and covered until the existing reveal phase. Preserve garment shading and Classic 64 treatment.
- Validate from front, side, rear and actual encounter camera at game distance; preserve full sequence and both trigger routes.
- Provide a one-click hosted B1 playtest with model preloaded, not a local GLB selection workflow.

Status: requirements recorded. Rigging, panel deformation, and B1 gameplay verification pending. Do not replace the approved production model until the user approves the retrofit playtest.
