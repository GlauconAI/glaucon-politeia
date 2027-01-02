# Go room: publish data without rebuilding 402V

Public course data only. No automatic vault sync. Check rights, lesson accuracy, personal identifiers and media links before releasing. The board and specialized controls ship as code; new standard studies ship as data.

1. An authorized database operator reviews and applies only `20270102000100_go_catalog_versions.sql` once in the correct project. No privileged key in the app. Check that there are no broad inherited grants. This does not run automatically on a website deployment.
2. For initialization use `go-assets/catalog.json` and revision 0. Otherwise download `/products/go/catalog` without caching, save its `items` array to a private working file and note `revision`. If revision 0 appears after activation, STOP: the website is using its bundled fallback. Check the actual current revision in the database. Never use a fallback to overwrite a newer edition.
3. Edit the array, then run (Node 24+, replace the example revision with the exact one read):

```sh
node --experimental-strip-types scripts/go-catalog.mjs check courses.json
node --experimental-strip-types scripts/go-catalog.mjs publish courses.json 1 > publish.sql
# Alternative: restore revision 1 when current is 2, creating revision 3
node --experimental-strip-types scripts/go-catalog.mjs rollback 1 2 > restore.sql
```

4. Review the JSON diff before generating SQL. Base64 is not encryption. Apply the chosen generated transaction through the authorized operator, not through a public endpoint. Concurrent updates fail on stale revision; rebase on the new content. Verify the revision and item IDs from `/products/go/catalog`, the `X-Go-Catalog` page header and the actual board in a browser. Keep working files outside Git.

## New lesson example

Append the following object to the array. Use a unique permanent lowercase ID; do not reuse IDs. Use 19x19 GTP coordinates (skip I), first 0 black / 1 white, focus = number of moves before the quiz, one step note per move. New studies use full board. Optional `video` accepts only a public Bilibili BV identifier, part and seconds. Related branches use lesson IDs. The first 28 positions retain legacy IDs and fixed geometry for saved progress and specialized tools. Specialized teaching panels may still require code. A single snapshot is limited to 800 entries and 1.2M JS string units; split into indexed topics before scaling beyond that.

```json
{
  "id": "straight-three",
  "title": "直三点中",
  "topic": "眼形",
  "category": "基础",
  "label": "直三",
  "kind": "study",
  "tags": "直三",
  "black": ["K18", "L18", "M18", "N18", "O18", "K19", "O19"],
  "white": [
    "J17",
    "K17",
    "L17",
    "M17",
    "N17",
    "O17",
    "P17",
    "J18",
    "P18",
    "J19",
    "P19"
  ],
  "first": 1,
  "whole": true,
  "focus": 0,
  "moves": ["M19"],
  "question": "黑棋只有直三眼形，白先下在哪里？",
  "why": "先占眼形中心，不让黑棋分出两眼。",
  "steps": ["白占中点，左右两边不能同时成眼。"],
  "related": ["go-10"]
}
```
