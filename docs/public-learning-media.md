# Public learning and media package

Implemented locally for the release candidate. No production deployment or game
transactions were performed by this work.

## Public routes and files

- `/how-to-play` and `/how-to-play.html` serve `ranked/public/how-to-play.html`.
- `/learning/` contains the public 13-lesson controller/content, synthetic study
  adapter, styles and seven study JSON files. Fetch URLs resolve relative to the
  module, so aliases and hash navigation do not change the study directory.
- Learning uses the shared `/presentation/board.mjs`, `fragments.mjs`,
  `fragment-overlay.mjs` and `board.css`; it has no runtime dependency on `design`.
- `/matches`, `/create` and `/archives` select the directory application. Existing
  `/player`, `/jury`, `?match=`, `#invite`, `#credits` and `#guest` routing remains.
- Landing uses the latest five `transparent-v3` films. Public guest listings remain
  immediately below the trailer. How to Play links appear in navigation and beside
  the trailer; no wallet is requested for learning or watching.

## Rebuild

Run `node tools/build-public-learning.mjs`. It copies the validated local teaching
  modules/studies with explicit public import paths and public menu wording, then
  copies the approved video outputs without re-encoding them. It generates public
  `tutorials.mjs`, file hashes and WebVTT chapter tracks from the approved timestamps.

Video sources remain in `videos/series-v9/output/transparent-v3` and the older
editions are retained. The public package is in
`ranked/public/tutorials/transparent-v3/`: MP4, JPG poster, English VTT, downloadable
SRT, transcript TXT, timeline JSON and chapter VTT. Approximate media size: 60 MB.
No additional intro is concatenated. Each film retains the approved 5.5 second
intro, first caption at 5.850 seconds and the original chapter timing.

Native players include English captions and chapter tracks. Expand **Chapters &
transcript** to seek a chapter or read/download the text. A chapter click seeks
without automatically starting sound.
Late server-status responses preserve the connected media section, including the
current playback position, captions and expanded chapter details. Repeated chapter
choices before metadata arrives apply only the latest selection.

## Accuracy and boundaries

The seven NPC games are **synthetic clear-state simulations**, reproduced from the
existing verified fixtures, not on-chain games. All 949 orders are retained.
Actor perspective hides opponent and neutral fleet counts. Full reveal is explicitly
hindsight; the training adapter rejects a DTO without the synthetic source marker.
Training never imports a wallet/transaction API.

Films cover v9 and use local FHE mock examples plus explanatory checkout/invitation
diagrams. The public text says this directly, and notes that available modes depend
on the deployed ruleset. Historical games keep their own rules. No false claim of
new production UI footage or real FHE validation is added.

## Verification

`node --test ranked/public-learning.test.mjs`: **6 passed, 0 failed**.

- Public routes preserve existing deep links.
- Seven published study files equal the verified local files; all 949 orders remain
  legal with actor-only knowledge and hidden opponent fleet values.
- All 30 copied media files have the same hashes as the approved export; chapter
  order, one intro and bounded timing are checked.
- Public tutorial imports/fetches use public paths and contain no local-service
  or wallet dependency.
- A late server response preserves media nodes and playback/caption/chapter state.
- Chapter seeks preserve paused/playing state; delayed metadata uses the latest
  requested chapter without reloading or moving focus into native video controls.

Syntax checks passed for the public entry, landing and learning controller.
Read-only HTTP validation against the actual public-file policy on localhost8830
passed **68 checks**: page aliases, learning/shared modules, seven study files,
five posters/captions/chapter tracks/transcripts/SRT files, and all five MP4s.
Content types are correct. Every film passed GET Range→206, HEAD→200 with no body,
HEAD Range→206 with no body, and unsatisfiable range→416 with `Content-Range`.
Evidence: `artifacts/public-learning/http-validation.json`.

End-to-end browser checks are handled by the main release integrator; browser
tooling is unavailable in this worker. They must not be inferred solely from Node
or HTTP checks above.
