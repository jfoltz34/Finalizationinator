// Two versions of the same small page, served from memory.
export const bad = `<!doctype html><html><head><meta charset="utf-8"><title>Approve change</title></head>
<body><div class="top">Approve change</div>
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
<input type="text">
<button style="color:#aaa;background:#fff">OK</button></body></html>`;
export const good = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Approve change</title></head>
<body><main><h1>Approve change</h1>
<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="">
<label>Reviewer note <input type="text" name="note"></label>
<button style="color:#1a1a1a;background:#fff">Approve</button></main></body></html>`;
