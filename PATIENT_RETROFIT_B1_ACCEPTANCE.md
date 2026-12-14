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

## V3 visual review — rejected collapse/gown anatomy
User correction: V3's added procedural rear hip tubes are unacceptable. Restore the continuous original source mesh (the 768 covered faces removed during the V1 conversion) using the same V2 bind transformations; remove both synthetic rear_hip groups. Fit opaque gown over real anatomy; keep rear seam/ties as cloth geometry. Check shoulder and leg clipping with full body present before acceptance.
The V3 viewer's simplified head-intact root rotation is also unacceptable as an encounter representation. Reuse the existing `PatientFatalBlocking.sample`, `PatientCollapse.sample` and rupture state from `patient_fatal_d048_voice_v2.js` with the updated rig, maintaining bent knees and loss of tension at rupture, slack limb motion, face-down settled headless remains and delayed natural seam separation. Verify that the visual transition is faithful to approved B1, including the kneeling/buckling read. The previous rig viewer is NOT approved for integration. The original encounter and production model must remain unchanged until a corrected playtest passes.

## V7 environmental playtest — APPROVED (2026-12-14)
User explicitly approved the B1 patient after playing V7. This supersedes the earlier pending/rejected prototype statuses above. Lock V6 anatomy, rig, shoulder/back gown fit, independent rear panels and V7 smooth vertex shading with improved exposed-skin readability as the B1 patient baseline. Preserve the full original encounter including all three psychic attacks, dialogue, fatal sequence, comedic reveal and B2 progression. Approved playtest: `playtest_b1_patient_retrofit_v7.html`; environment: `dumb_b1_patient_retrofit_v7.html`; encounter module: `patient_b1_retrofit_v7_encounter.js`. The isolated playtest is approved; production-build merge is not performed by this documentation update. This validates the retrofit pipeline for future character work, not blanket approval of other character models.
