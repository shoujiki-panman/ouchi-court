// Only the local game can reach the original court API via this bridge.
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const path = require("node:path");
const host = "127.0.0.1:8899";
const base = "https://ouchi-court.panman.workers.dev";
const root = path.join(__dirname, "../public");
const types = {css:"text/css",html:"text/html; charset=utf-8",js:"text/javascript; charset=utf-8",
  jpg:"image/jpeg",png:"image/png",mp3:"audio/mpeg"};

// GPT-Live の鍵。環境変数か、本人だけが読めるファイルから。リポジトリには置かない
function openaiKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY.trim();
  const file = process.env.OPENAI_KEY_FILE || path.join(require("node:os").homedir(),".config","ouchi-court","openai-api-key");
  try { return fs.readFileSync(file,"utf8").trim(); } catch { return ""; }
}
// 鍵がこの Mac にあれば、公開中の Worker を通さず直接 OpenAI に頼む
async function gptLive(req,res) {
  const send = (status,data) => {
    res.writeHead(status,{"Content-Type":"application/json"});
    res.end(JSON.stringify(data));
  };
  try {
    let body="";
    req.setEncoding("utf8");
    for await (const part of req) {
      body+=part;
      if (body.length>100000) { send(413,{error:"大きすぎます"}); return req.destroy(); }
    }
    const {openGptLive} = await import("../src/gpt-live.mjs");
    send(200,await openGptLive(openaiKey(),JSON.parse(body)));
  } catch (e) { send(e.status||502,{error:e.status?e.message:"GPT-Live につながりませんでした"}); }
}

function serve(req,res) {
  const fail = (status=403) => {
    if (res.headersSent) return res.destroy();
    res.writeHead(status, {"Content-Type":"application/json"});
    res.end(JSON.stringify({error:"通信できませんでした（"+status+"）"}));
  };
  if (req.headers.host !== host) return fail();
  const route = req.url.split("?")[0];
  res.setHeader("Cache-Control","no-store");
  res.setHeader("X-Frame-Options","DENY");
  const api = req.method==="POST" && /^\/api\/[a-z-]+$/.test(route)
    && req.headers.origin==="http://"+host;
  const asset = req.method==="GET" && /^\/(img|img\/robot|crowd|voice|bgm)\/[\w.-]+\.(png|jpg|mp3)$/.test(route);
  const page = req.method==="GET" && (route==="/" || /^\/[\w.-]+\.(html|js|css)$/.test(route));
  if (asset || page) {
    let file = path.join(root,route==="/"? "index.html":route.slice(1));
    if(route.startsWith("/bgm/") && !fs.existsSync(file)){
      const dir=process.env.COURT_BGM_DIR || path.join(require("node:os").homedir(),"Developer","ouchi-court","public","bgm");
      file=path.join(dir,path.basename(route));
    }
    if (fs.existsSync(file) && fs.statSync(file).isFile()) {
      const size=fs.statSync(file).size;
      const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||"");
      const start=range?Number(range[1]):0;
      const end=range?.[2]?Math.min(size-1,Number(range[2])):size-1;
      if (start>end) return fail(416);
      res.setHeader("Content-Type",types[file.split(".").pop()]);
      res.setHeader("Accept-Ranges","bytes");
      res.setHeader("Content-Length",end-start+1);
      if(range) {res.statusCode=206;res.setHeader("Content-Range",`bytes ${start}-${end}/${size}`)}
      return fs.createReadStream(file,{start,end}).on("error",()=>res.destroy()).pipe(res);
    }
  }
  if (!api && !asset) return fail(404);
  if (route==="/api/gpt-live") return void gptLive(req,res);
  const headers={};
  for (const k of ["content-type","content-length","x-passphrase","x-court-id","range"])
    if(req.headers[k]) headers[k]=req.headers[k];
  const up=https.request(base+route,{method:req.method,headers,timeout:90000},r=>{
    const h={};
    for(const k of ["content-type","content-length","content-range","accept-ranges","content-encoding"])
      if(r.headers[k]) h[k]=r.headers[k];
    res.writeHead(r.statusCode,h);
    r.pipe(res);
  });
  up.on("timeout",()=>up.destroy());
  up.on("error",()=>fail(502));
  req.pipe(up);
}
module.exports=serve;
if(require.main===module){
  const server=http.createServer(serve);
  server.on("error",e=>{console.error(e.code==="EADDRINUSE"?"ポート 8899 は使用中です。おうち裁判を開いている場合は元のタブを確認してください。":e.message);process.exit(1)});
  server.listen(8899,"127.0.0.1",()=>{
    if(process.argv[2]) fs.writeFileSync(process.argv[2],"ready");
    else console.log("おうち裁判 http://"+host+"/  終了は Control+C");
  });
  setInterval(()=>{if(process.ppid===1)process.exit()},3000);
}
