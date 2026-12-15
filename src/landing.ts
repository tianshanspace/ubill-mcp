/**
 * Public landing page served at "/", in Georgian. It shows the connector URL,
 * setup steps for each supported AI tool, and what the connector can do.
 *
 * Logos: put official SVGs in public/logos/<id>.svg (see public/logos/README.md).
 * If a file is missing, the tool's name shows without a logo.
 */

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

type Step = { t: string; d: string; code?: string };
type Client = { id: string; name: string; steps: (url: string) => Step[]; note?: string };

const TRY: Step = { t: "სცადეთ", d: "ჰკითხეთ: „რამდენი SMS დაგვრჩა?“ პირველად ასისტენტი ubill-ის ხელსაწყოს გამოყენების ნებართვას გთხოვთ." };

const CLIENTS: Client[] = [
  {
    id: "claude",
    name: "Claude",
    steps: () => [
      { t: "გახსენით Connectors", d: "Claude-ში გადადით <b>Customize → Connectors</b>, შემდეგ <b>Add → Add custom connector</b>." },
      { t: "ჩასვით მისამართი", d: "სახელად მიუთითეთ <b>ubill</b>, ჩასვით კონექტორის მისამართი და შესვლის მეთოდად აირჩიეთ <b>OAuth</b>." },
      { t: "შედით ubill-ში", d: "დააჭირეთ <b>Connect</b>-ს. ubill-ის გვერდზე ჩასვით API გასაღები და ავტომატურად დაბრუნდებით Claude-ში." },
    ],
    note: "Team ან Enterprise გეგმაზე მფლობელი კონექტორს ერთხელ ამატებს <b>Organization settings → Connectors</b>-ში. ამის შემდეგ თითოეული წევრი მხოლოდ მე-3 ნაბიჯს ასრულებს.",
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    steps: () => [
      { t: "გახსენით Plugins", d: "ChatGPT-ში გადადით <b>Plugins</b>-ზე, დააჭირეთ <b>+</b>-ს და აირჩიეთ <b>Add custom MCP server</b>." },
      { t: "ჩასვით მისამართი", d: "სახელად მიუთითეთ <b>ubill</b>, ჩასვით კონექტორის მისამართი და ავთენტიფიკაციად აირჩიეთ <b>OAuth</b>." },
      { t: "შედით ubill-ში", d: "დააჭირეთ <b>Connect</b>-ს. ubill-ის გვერდზე ჩასვით API გასაღები და ავტომატურად დაბრუნდებით ChatGPT-ში." },
    ],
    note: "Business, Enterprise და Edu გეგმებზე ადმინისტრატორს შეიძლება ჯერ custom MCP სერვერების დაშვება დასჭირდეს. Plus და Pro გეგმებზე ChatGPT შესაძლოა მხოლოდ წაკითხვის ქმედებებს უშვებდეს.",
  },
  {
    id: "claude-code",
    name: "Claude Code",
    steps: (url) => [
      { t: "დაამატეთ სერვერი", d: "ტერმინალში გაუშვით:", code: `claude mcp add --transport http ubill ${url}` },
      { t: "შედით ubill-ში", d: "Claude Code-ში აკრიფეთ <b>/mcp</b>, აირჩიეთ <b>ubill</b> და შემდეგ <b>Authenticate</b>. ბრაუზერში ჩასვით API გასაღები." },
      TRY,
    ],
  },
  {
    id: "codex",
    name: "Codex",
    steps: (url) => [
      { t: "დაამატეთ სერვერი", d: "ტერმინალში გაუშვით:", code: `codex mcp add ubill --url ${url}` },
      { t: "შედით ubill-ში", d: "გაუშვით ქვემოთ მოცემული ბრძანება. ბრაუზერში ubill-ის გვერდი გაიხსნება, სადაც API გასაღებს ჩასვამთ.", code: "codex mcp login ubill" },
      TRY,
    ],
    note: "Codex CLI, IDE გაფართოება და ChatGPT-ის დესკტოპ აპლიკაცია ერთსა და იმავე პარამეტრებს იყენებენ, ამიტომ საკმარისია ერთხელ დამატება.",
  },
  {
    id: "cursor",
    name: "Cursor",
    steps: (url) => [
      { t: "დაამატეთ სერვერი", d: "ჩაწერეთ ფაილში <b>~/.cursor/mcp.json</b>:", code: `{\n  "mcpServers": {\n    "ubill": { "url": "${url}" }\n  }\n}` },
      { t: "შედით ubill-ში", d: "<b>Cursor Settings → MCP</b>-ში ubill-ის გვერდით დააჭირეთ შესვლის ღილაკს და ბრაუზერში ჩასვით API გასაღები." },
      TRY,
    ],
  },
  {
    id: "vscode",
    name: "VS Code",
    steps: (url) => [
      { t: "დაამატეთ სერვერი", d: "პროექტში შექმენით ფაილი <b>.vscode/mcp.json</b>:", code: `{\n  "servers": {\n    "ubill": { "type": "http", "url": "${url}" }\n  }\n}` },
      { t: "შედით ubill-ში", d: "ფაილში ubill-ის ზემოთ დააჭირეთ <b>Start</b>-ს. შესვლის მოთხოვნისას ბრაუზერში ჩასვით API გასაღები." },
      TRY,
    ],
    note: "ხელსაწყოები ხელმისაწვდომია Copilot Chat-ის Agent რეჟიმში.",
  },
];

const TOOLS: { area: string; items: [string, boolean][] }[] = [
  {
    area: "SMS",
    items: [
      ["შეტყობინების გაგზავნა ერთ ან ბევრ ნომერზე", true],
      ["თითო ნომერზე განსხვავებული ტექსტის გაგზავნა", true],
      ["დარჩენილი SMS კრედიტის შემოწმება", false],
      ["მიწოდების სტატუსის ნახვა", false],
      ["შემომავალი შეტყობინებების წაკითხვა", false],
      ["გამგზავნის სახელების ნახვა, დამატება და წაშლა", true],
    ],
  },
  {
    area: "კლიენტები",
    items: [
      ["კლიენტის მოძებნა ტელეფონის ნომრით", false],
      ["კლიენტისა და მისი ანგარიშების ნახვა", false],
      ["კლიენტის დამატება ან რედაქტირება", true],
    ],
  },
  {
    area: "ანგარიშები",
    items: [
      ["ანგარიშის, ბალანსისა და სტატუსის ნახვა", false],
      ["ანგარიშის დამატება, რედაქტირება ან სტატუსის შეცვლა", true],
      ["ანგარიშისთვის კრედიტის მიცემა თარიღამდე", true],
    ],
  },
  {
    area: "გადახდები",
    items: [
      ["ყველა გადახდის ან ერთი ანგარიშის გადახდების ნახვა", false],
      ["გადახდის დაფიქსირება", true],
    ],
  },
];

function logo(_c: Client) {
  return "";
}

export function landingPage(mcpUrl: string, readOnly: boolean): string {
  const url = esc(mcpUrl);

  const chips = CLIENTS.map(
    (c, i) =>
      `<a class="chip" href="#connect" data-client="${c.id}"${i === 0 ? ' aria-current="true"' : ""}>${logo(c)}<span>${c.name}</span></a>`,
  ).join("");

  const tabs = CLIENTS.map(
    (c, i) =>
      `<button role="tab" id="t-${c.id}" aria-controls="p-${c.id}" aria-selected="${i === 0}"${i ? ' tabindex="-1"' : ""}>${c.name}</button>`,
  ).join("");

  const panels = CLIENTS.map(
    (c, i) => `<div class="panel" role="tabpanel" id="p-${c.id}" aria-labelledby="t-${c.id}"${i ? " hidden" : ""}>
      <ol class="steps">${c
        .steps(mcpUrl)
        .map(
          (s) =>
            `<li><h3>${s.t}</h3><p>${s.d}</p>${
              s.code ? `<div class="cmd"><div class="cmdbar"><span>${s.code.startsWith("{") ? "JSON" : "Terminal"}</span><button type="button" class="cp">კოპირება</button></div><pre><code>${esc(s.code)}</code></pre></div>` : ""
            }</li>`,
        )
        .join("")}</ol>
      ${c.note ? `<p class="note">${c.note}</p>` : ""}
    </div>`,
  ).join("");

  const toolLists = TOOLS.map(
    (g) => `<div class="area">
      <h3>${g.area}</h3>
      <ul>${g.items
        .filter(([, write]) => !(readOnly && write))
        .map(([label, write]) => `<li${write ? ' class="w"' : ""}>${label}</li>`)
        .join("")}</ul>
    </div>`,
  ).join("");

  const names = JSON.stringify(CLIENTS.map((c) => ({ id: c.id, name: c.name })));

  return `<!doctype html>
<html lang="ka">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#000000">
<title>ubill თქვენს AI ასისტენტში</title>
<meta name="description" content="არაოფიციალური კონექტორი. დააკავშირეთ ubill Claude-ს, ChatGPT-ს, Codex-ს და სხვა AI ასისტენტებს: SMS-ის გაგზავნა და ბილინგის მართვა უბრალო ენით.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Georgian:wght@400;500;600&family=Noto+Serif+Georgian:wght@500;600&family=Onest:wght@400;500;600&display=swap" rel="stylesheet">
<style>
:root{
  --bg:#000; --raise:#0A0A0B; --raise2:#111113; --line:rgba(255,255,255,.09); --line2:rgba(255,255,255,.16);
  --fg:#F5F5F4; --muted:#A1A1A6; --dim:#6E6E73; --amber:#F3C969;
  --serif:"Noto Serif Georgian",Georgia,serif;
  --body:"Onest","Noto Sans Georgian",system-ui,sans-serif;
  --mono:ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth;background:var(--bg)}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;background:var(--bg);color:var(--fg);font:16.5px/1.65 var(--body);-webkit-font-smoothing:antialiased}
a{color:var(--fg)}
:focus-visible{outline:2px solid var(--fg);outline-offset:3px;border-radius:8px}
.wrap{max-width:1080px;margin:0 auto;padding:0 28px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* nav */
header.top{position:sticky;top:0;z-index:5;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);background:rgba(0,0,0,.6);border-bottom:1px solid var(--line)}
header.top .wrap{display:flex;align-items:center;justify-content:space-between;height:64px}
.mark{font:600 18px/1 var(--body);letter-spacing:-.01em}
.mark span{color:var(--dim);font-weight:500}
.nav{display:flex;gap:6px;align-items:center}
.nav a{color:var(--muted);text-decoration:none;font-size:14.5px;padding:8px 12px;border-radius:999px}
.nav a:hover{color:var(--fg)}
.nav a.pill{background:var(--fg);color:#000;font-weight:600}
.nav a.pill:hover{background:#fff}

/* hero */
.hero{position:relative;text-align:center;padding:110px 0 72px;overflow:hidden}
.ray{position:absolute;inset:-120px 0 auto 0;height:620px;pointer-events:none;
  background:radial-gradient(60% 55% at 50% 0%,rgba(255,255,255,.16),rgba(255,255,255,.04) 45%,transparent 70%)}
.hero::after{content:"";position:absolute;left:50%;top:0;width:1px;height:110px;background:linear-gradient(var(--line2),transparent)}
.hero > .wrap{position:relative}
h1{margin:0 auto 26px;font-family:var(--serif);font-weight:500;letter-spacing:-.02em;line-height:1.08;
  background:linear-gradient(180deg,#fff 30%,#9A9AA0);-webkit-background-clip:text;background-clip:text;color:transparent}
h1 .l1{display:block;font-size:clamp(52px,8vw,96px)}
h1 .l2{display:inline-flex;align-items:baseline;justify-content:center;font-size:clamp(40px,6.4vw,78px)}
.rot{display:inline-block;transition:opacity .3s ease,transform .3s ease,filter .3s ease;background:inherit;-webkit-background-clip:text;background-clip:text}
.rot img{display:block;height:.9em;width:auto;max-width:5em;margin:.08em 0 .02em;filter:brightness(0) invert(1)}
.rot.logo{transform-origin:center}
.rot.out{opacity:0;transform:translateY(-.25em);filter:blur(6px)}
.rot.in{opacity:0;transform:translateY(.25em);filter:blur(6px);transition:none}
.unoff{display:inline-block;margin:0 0 28px;padding:6px 14px;border:1px solid var(--line2);border-radius:999px;font-size:13px;color:var(--muted);background:rgba(255,255,255,.03)}
.unoff a{color:var(--fg);text-decoration:none;border-bottom:1px solid var(--line2)}
.unoff a:hover{border-color:var(--fg)}
.lede{font-size:18.5px;color:var(--muted);max-width:46ch;margin:0 auto 40px}

.urlbox{margin:0 auto;max-width:600px;display:flex;align-items:center;gap:10px;background:var(--raise);border:1px solid var(--line2);border-radius:14px;padding:8px 8px 8px 20px;text-align:left}
.urlbox code{flex:1;min-width:0;font:14.5px/1.4 var(--mono);color:var(--fg);overflow-x:auto;white-space:nowrap}
.urlbox code::before{content:"$ ";color:var(--dim)}
button.copy{flex:none;font:600 14.5px var(--body);background:var(--fg);color:#000;border:0;border-radius:999px;padding:10px 18px;cursor:pointer;min-width:118px}
button.copy:hover{background:#fff}
.hint{font-size:14px;color:var(--dim);margin:14px auto 0;max-width:56ch}

.works{margin:64px auto 0;max-width:820px}
.works p{font-size:13.5px;color:var(--dim);margin:0 0 18px}
.chips{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 28px}
.chip{display:inline-flex;align-items:center;gap:9px;padding:8px 4px;color:var(--dim);text-decoration:none;font:500 16px var(--body);transition:color .3s}
.chip img{display:block;width:20px;height:20px;object-fit:contain;filter:grayscale(1) brightness(1.6);opacity:.55;transition:opacity .3s}
.chip:hover,.chip[aria-current=true]{color:var(--fg)}
.chip:hover img,.chip[aria-current=true] img{opacity:1}

/* demo window */
.window{margin:84px auto 0;max-width:760px;background:linear-gradient(180deg,var(--raise2),var(--raise));border:1px solid var(--line2);border-radius:16px;text-align:left;box-shadow:0 40px 120px -40px rgba(255,255,255,.08)}
.window .bar{display:flex;align-items:center;gap:7px;padding:12px 16px;border-bottom:1px solid var(--line)}
.window .bar i{width:10px;height:10px;border-radius:50%;background:#2A2A2E}
.window .bar span{margin-left:10px;font-size:12.5px;color:var(--dim)}
.chat{padding:24px;display:flex;flex-direction:column;gap:12px}
.msg{max-width:82%;padding:11px 15px;border-radius:14px;font-size:15px;line-height:1.55}
.msg.you{align-self:flex-end;background:#1F1F23;border:1px solid var(--line)}
.msg.ai{align-self:flex-start;color:#D6D6D9;padding-left:2px}
.msg b{color:var(--fg);font-weight:600}
.call{align-self:flex-start;font:12.5px var(--mono);color:var(--dim);display:flex;gap:8px;align-items:center;border:1px solid var(--line);border-radius:8px;padding:5px 10px}
.call i{width:6px;height:6px;border-radius:50%;background:#4ADE80}

/* sections */
section.s{border-top:1px solid var(--line)}
section.s .wrap{padding-top:112px;padding-bottom:112px}
.head{text-align:center;max-width:680px;margin:0 auto 56px}
h2{font:500 clamp(32px,4.2vw,50px)/1.12 var(--serif);letter-spacing:-.015em;margin:0 0 16px;
  background:linear-gradient(180deg,#fff 40%,#9A9AA0);-webkit-background-clip:text;background-clip:text;color:transparent}
.head p{color:var(--muted);margin:0}

/* setup panel */
.panelbox{background:var(--raise);border:1px solid var(--line2);border-radius:16px;overflow:hidden}
.tabs{display:flex;gap:2px;padding:6px;border-bottom:1px solid var(--line);overflow-x:auto;scrollbar-width:none}
.tabs::-webkit-scrollbar{display:none}
.tabs button{flex:none;font:500 14.5px var(--body);border:0;background:transparent;color:var(--dim);padding:9px 16px;border-radius:9px;cursor:pointer}
.tabs button:hover{color:var(--fg)}
.tabs button[aria-selected=true]{background:#1C1C20;color:var(--fg)}
.panel{padding:36px 32px 34px}
.panel[hidden]{display:none}
.steps{list-style:none;counter-reset:s;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:36px}
.steps li{counter-increment:s;min-width:0}
.steps li::before{content:counter(s);display:grid;place-items:center;width:28px;height:28px;border-radius:8px;border:1px solid var(--line2);font:500 13px var(--mono);color:var(--muted);margin-bottom:16px}
.steps h3{font:600 17px/1.35 var(--body);margin:0 0 6px}
.steps p{margin:0;color:var(--muted);font-size:15px}
.steps b{color:var(--fg);font-weight:500}
.cmd{position:relative;margin-top:14px;background:#000;border:1px solid var(--line);border-radius:10px}
.cmdbar{display:flex;align-items:center;justify-content:space-between;padding:6px 6px 6px 14px;border-bottom:1px solid var(--line);font:12px var(--mono);color:var(--dim)}
.cmd pre{margin:0;padding:12px 14px;color:#E4E4E7;font:13px/1.6 var(--mono);white-space:pre-wrap;word-break:break-all}
.cmd .cp{font:500 12px var(--body);background:#1C1C20;color:var(--muted);border:1px solid var(--line);border-radius:7px;padding:4px 9px;cursor:pointer}
.cmd .cp:hover,.cmd .cp[data-done]{color:var(--fg)}
.note{margin:32px 0 0;padding-top:20px;border-top:1px solid var(--line);font-size:14.5px;color:var(--muted)}
.note b{color:var(--fg);font-weight:500}

/* tools grid */
.areas{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border:1px solid var(--line);border-radius:16px;overflow:hidden}
.area{padding:28px 26px;border-right:1px solid var(--line)}
.area:last-child{border-right:0}
.area h3{font:600 15px var(--body);margin:0 0 16px;color:var(--fg)}
.area ul{list-style:none;margin:0;padding:0}
.area li{padding:9px 0;font-size:14.5px;line-height:1.45;color:var(--muted);border-top:1px solid var(--line)}
.area li.w::after{content:"ჯერ გკითხავთ";display:inline-block;margin-left:8px;font-size:11.5px;font-weight:500;color:var(--amber);border:1px solid rgba(243,201,105,.35);padding:0 7px;border-radius:999px;vertical-align:1px}
.legend{font-size:14px;color:var(--dim);margin:22px 0 0;text-align:center}

/* key */
.two{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:16px;overflow:hidden}
.two > div{background:var(--bg);padding:30px 30px 6px}
.two h3{font:600 16.5px var(--body);margin:0 0 8px}
.two p{color:var(--muted);margin:0 0 24px;font-size:15px}

footer{border-top:1px solid var(--line);padding:32px 0 44px;font-size:14px;color:var(--dim)}
footer .wrap{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}
footer .disc{max-width:70ch}
footer .by a{color:var(--fg);border-bottom:1px solid var(--line2)}
footer a{color:var(--muted);text-decoration:none}
footer a:hover{color:var(--fg)}

@media (max-width:900px){
  .steps{grid-template-columns:1fr;gap:30px}
  .areas{grid-template-columns:1fr 1fr}
  .area:nth-child(2){border-right:0}
  .area:nth-child(-n+2){border-bottom:1px solid var(--line)}
  .two{grid-template-columns:1fr}
}
@media (max-width:560px){
  .wrap{padding:0 18px}
  .nav a:not(.pill){display:none}
  .hero{padding-top:72px}
  .urlbox{flex-direction:column;align-items:stretch;padding:12px}
  .urlbox code{padding:4px 4px 6px}
  .areas{grid-template-columns:1fr}
  .area{border-right:0;border-bottom:1px solid var(--line)}
  .area:last-child{border-bottom:0}
  .panel{padding:28px 20px}
  .msg{max-width:92%}
}
</style>
</head>
<body>
<header class="top">
  <div class="wrap">
    <div class="mark">ubill</div>
    <nav class="nav" aria-label="მთავარი">
      <a href="#connect">დაკავშირება</a>
      <a href="#can">შესაძლებლობები</a>
      <a href="https://ubill.ge/api-docs">API</a>
      <a class="pill" href="#connect">დაწყება</a>
    </nav>
  </div>
</header>

<main class="hero">
  <div class="ray" aria-hidden="true"></div>
  <div class="wrap">
    <p class="unoff">არაოფიციალური კონექტორი, აგებული <a href="https://ubill.ge/api-docs">ubill.ge-ს API</a>-ზე</p>
    <h1><span class="l1">ubill</span><span class="l2" aria-hidden="true"><span class="rot" id="rot">Claude</span><span id="sfx">-ში</span></span><span class="sr">ubill თქვენს AI ასისტენტში</span></h1>
    <p class="lede">დააკავშირეთ ubill-ის ანგარიში ერთხელ და უბრალო ენით სთხოვეთ SMS-ის გაგზავნა, მიწოდების შემოწმება, კლიენტის მოძებნა ან გადახდის დაფიქსირება.</p>
    <div class="urlbox">
      <code id="url" aria-label="კონექტორის მისამართი">${url}</code>
      <button class="copy" type="button" id="copy">კოპირება</button>
    </div>
    <p class="hint">ჩასვით ეს მისამართი თქვენს AI ასისტენტში. შესვლისას დაგჭირდებათ ubill-ის API გასაღები.</p>

    <div class="works">
      <p>მუშაობს ყველა ასისტენტთან, რომელიც MCP-ს უჭერს მხარს</p>
      <nav class="chips" aria-label="მხარდაჭერილი ასისტენტები">${chips}</nav>
    </div>

    <div class="window" aria-label="საუბრის მაგალითი">
      <div class="bar"><i></i><i></i><i></i><span>მაგალითი</span></div>
      <div class="chat">
        <div class="msg you">რამდენი SMS დაგვრჩა და მიუვიდა თუ არა გუშინდელი შეხსენება 599 12 34 56-ს?</div>
        <div class="call"><i></i>ubill_get_sms_balance</div>
        <div class="call"><i></i>ubill_get_delivery_report</div>
        <div class="msg ai">დაგრჩათ <b>4 820 SMS</b>. შეხსენება ნომერს 995599123456 გუშინ 18:04-ზე მიუვიდა.</div>
        <div class="msg you">გაუგზავნე მადლობის შეტყობინება ჩვენი სახელით.</div>
        <div class="msg ai">აი, ტექსტი. დადასტურების შემდეგ გავგზავნი <b>MyCafe</b>-ის სახელით ნომერზე 995599123456.</div>
      </div>
    </div>
  </div>
</main>

<section class="s" id="connect" aria-labelledby="connect-h">
  <div class="wrap">
    <div class="head">
      <h2 id="connect-h">დაკავშირება ერთ წუთში</h2>
      <p>თითოეული მომხმარებელი უკავშირდება საკუთარი ubill API გასაღებით და ხედავს მხოლოდ საკუთარი კომპანიის მონაცემებს.</p>
    </div>
    <div class="panelbox">
      <div class="tabs" role="tablist" aria-label="აირჩიეთ ასისტენტი">${tabs}</div>
      ${panels}
    </div>
  </div>
</section>

<section class="s" id="can" aria-labelledby="can-h">
  <div class="wrap">
    <div class="head">
      <h2 id="can-h">რისი გაკეთება შეუძლია</h2>
      <p>სთხოვეთ ნებისმიერი მათგანი საკუთარი სიტყვებით. ყველაფერი, რაც შეტყობინებას აგზავნის ან მონაცემებს ცვლის, ჯერ თქვენს დადასტურებას ელოდება.</p>
    </div>
    <div class="areas">${toolLists}</div>
    ${readOnly ? `<p class="legend">ეს კონექტორი მხოლოდ წაკითხვის რეჟიმშია: შეუძლია ინფორმაციის მოძებნა, მაგრამ ვერ აგზავნის SMS-ს და ვერ ცვლის მონაცემებს.</p>` : ""}
  </div>
</section>

<section class="s" aria-labelledby="key-h">
  <div class="wrap">
    <div class="head">
      <h2 id="key-h">თქვენი API გასაღები</h2>
    </div>
    <div class="two">
      <div>
        <h3>სად ვიპოვო</h3>
        <p>კომპანიის API გასაღები თქვენს ubill-ის პანელშია. თუ რამდენიმე გასაღების შექმნა შეგიძლიათ, AI-სთვის ცალკე შექმენით, რომ საჭიროების შემთხვევაში გათიშოთ ისე, რომ სხვა ინტეგრაციები არ დაზიანდეს.</p>
        <h3>თუ შესვლისას IP-ის შეცდომაა</h3>
        <p>თქვენი გასაღები მხოლოდ კონკრეტული IP მისამართებიდან მუშაობს. დაამატეთ ამ სერვერის IP გასაღების პარამეტრებში ubill-ში და ხელახლა დაუკავშირდით.</p>
      </div>
      <div>
        <h3>როგორ ინახება</h3>
        <p>გასაღები მოწმდება ubill-თან და შემდეგ იმალება დაშიფრულ ტოკენში, რომელიც მხოლოდ თქვენს ასისტენტს აქვს. ეს სერვერი მას არსად ინახავს.</p>
        <h3>როგორ გავთიშო</h3>
        <p>წაშალეთ ან გათიშეთ ubill კონექტორი თქვენს AI ასისტენტში. ყველგან ერთბაშად წვდომის შესაწყვეტად შეცვალეთ ან წაშალეთ გასაღები ubill-ში.</p>
      </div>
    </div>
  </div>
</section>

<footer>
  <div class="wrap">
    <span class="disc">ეს არაოფიციალური პროექტია და არ არის ubill-ის პროდუქტი. ის მუშაობს ubill.ge-ს საჯარო API-ზე, თქვენივე API გასაღებით. ubill-ის სახელი და ბრენდი მის მფლობელს ეკუთვნის.</span>
    <span class="by">შექმნილია <a href="https://tianshanspace.ge/" rel="noopener">tianshanspace.ge</a>-ის მიერ</span>
  </div>
</footer>

<script>
(function(){
  var CL=${names};
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;

  function flash(btn,label,done){btn.textContent=done;btn.setAttribute('data-done','');setTimeout(function(){btn.textContent=label;btn.removeAttribute('data-done')},1800)}
  function copy(text,btn,label){
    if(navigator.clipboard){navigator.clipboard.writeText(text).then(function(){flash(btn,label,'დაკოპირდა')},function(){btn.textContent='⌘C / Ctrl+C'})}
    else btn.textContent='⌘C / Ctrl+C';
  }
  var cbtn=document.getElementById('copy');
  cbtn.addEventListener('click',function(){copy(document.getElementById('url').textContent,cbtn,'კოპირება')});
  [].forEach.call(document.querySelectorAll('.cmd .cp'),function(b){
    b.addEventListener('click',function(){copy(b.closest('.cmd').querySelector('code').textContent,b,'კოპირება')});
  });

  // tabs
  var tabs=[].slice.call(document.querySelectorAll('[role=tab]'));
  function pick(id,focus){
    tabs.forEach(function(x){var on=x.id==='t-'+id;x.setAttribute('aria-selected',on);x.tabIndex=on?0:-1;document.getElementById(x.getAttribute('aria-controls')).hidden=!on;if(on&&focus)x.focus()});
  }
  tabs.forEach(function(t,i){
    t.addEventListener('click',function(){pick(t.id.slice(2))});
    t.addEventListener('keydown',function(e){
      if(e.key!=='ArrowRight'&&e.key!=='ArrowLeft')return;e.preventDefault();
      var n=tabs[(i+(e.key==='ArrowRight'?1:tabs.length-1))%tabs.length];pick(n.id.slice(2),true);
    });
  });

  // headline rotation, synced with the chips
  var rot=document.getElementById('rot'),sfx=document.getElementById('sfx'),chips=[].slice.call(document.querySelectorAll('.chip')),i=0,timer;
  // Logos come from /logos/<id>.svg (or .png). Where one is missing, the name shows instead.
  var LOGO={};
  CL.forEach(function(c){
    var tryLoad=function(ext,next){var im=new Image();im.onload=function(){LOGO[c.id]=im.src;addChipLogo(c.id,im.src);if(CL[i].id===c.id)paint(CL[i])};im.onerror=next;im.src='/logos/'+c.id+'.'+ext};
    tryLoad('svg',function(){tryLoad('webp',function(){tryLoad('png',function(){})})});
  });
  function addChipLogo(id,src){
    var ch=document.querySelector('.chip[data-client="'+id+'"]');
    if(ch&&!ch.querySelector('img')){var im=document.createElement('img');im.alt='';im.width=20;im.height=20;im.src=src;ch.insertBefore(im,ch.firstChild)}
  }
  function paint(c){
    if(LOGO[c.id]){rot.innerHTML='<img alt="" src="'+LOGO[c.id]+'">';rot.classList.add('logo');sfx.style.display='none'}
    else{rot.textContent=c.name;rot.classList.remove('logo');sfx.style.display=''}
  }
  function show(k){
    i=k;var c=CL[k];
    chips.forEach(function(ch){ch.setAttribute('aria-current',ch.getAttribute('data-client')===c.id)});
    if(reduce){paint(c);return}
    rot.classList.add('out');
    setTimeout(function(){paint(c);rot.classList.remove('out');rot.classList.add('in');rot.offsetWidth;rot.classList.remove('in')},280);
  }
  function start(){stop();timer=setInterval(function(){show((i+1)%CL.length)},2400)}
  function stop(){clearInterval(timer)}
  chips.forEach(function(ch,k){
    ch.addEventListener('click',function(){stop();show(k);pick(CL[k].id)});
  });
  if(!reduce)start();

  var h=location.hash.slice(1);
  if(CL.some(function(c){return c.id===h})){var k=CL.findIndex(function(c){return c.id===h});stop();show(k);pick(h)}
})();
</script>
</body>
</html>`;
}
