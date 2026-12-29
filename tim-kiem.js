/* Nút tìm kiếm dùng chung cho trang chủ và mọi trang môn.
   Gắn vào trang bằng một dòng: <script src="../tim-kiem.js" defer></script> (trang chủ: src="tim-kiem.js").
   Không có file chỉ mục riêng: khi mở ô tìm kiếm, script đọc danh sách SUBJECTS ở trang chủ rồi đọc thẳng
   nội dung từng môn (mảng DC, hoặc các <section id> nếu trang không có DC), nên sửa bài hay thêm môn là tìm được ngay. */
(function(){
'use strict';
const ROOT=new URL('.',document.currentScript.src);
const KEY='va-tim', KEY_GO='va-tim-mo';
const store={get(k){try{return sessionStorage.getItem(k)}catch(e){return null}},set(k,v){try{sessionStorage.setItem(k,v)}catch(e){}},del(k){try{sessionStorage.removeItem(k)}catch(e){}}};
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const samePage=path=>new URL(path,ROOT).pathname===location.pathname.replace(/index\.html$/,'');

/* ---------- Chữ tiếng Việt ----------
   Mỗi từ có 3 dạng: f (bỏ hết dấu), q (giữ â ê ô ơ ư ă đ, bỏ thanh), t (thanh).
   Tách thanh ra nên "khoẻ" và "khỏe", "hoá" và "hóa" được coi là một. */
const TONE=/[\u0300\u0301\u0303\u0309\u0323]/g, MARK=/[\u0300-\u036f]/g, WORD=/[\p{L}\p{M}\p{N}]+/gu;
const cache=new Map();
function norm(w){
  let r=cache.get(w);
  if(!r){const d=w.toLowerCase().normalize('NFD');
    r={q:d.replace(TONE,'').normalize('NFC'),t:(d.match(TONE)||[]).join(''),f:d.replace(MARK,'').replace(/đ/g,'d')};cache.set(w,r)}
  return r;
}
const words=s=>Array.from(s.matchAll(WORD),m=>({n:norm(m[0]),s:m.index,e:m.index+m[0].length}));
function parseQuery(s){
  const w=words(s).map(x=>x.n);
  return {w,strict:w.some(x=>x.t||x.q!==x.f)};
}
/* Từ cuối có thể đang gõ dở nên chỉ cần khớp phần đầu. */
function hit(n,q,last,strict){
  if(!(last?n.f.startsWith(q.f):n.f===q.f))return false;
  if(!strict)return true;
  return last?n.q.startsWith(q.q)&&(!q.t||n.t===q.t):n.q===q.q&&n.t===q.t;
}
/* Trả về {phrase, at:[chỉ số từ]} nếu đoạn chứa đủ các từ; phrase = các từ đứng liền nhau. */
function match(ws,Q,strict){
  const k=Q.w.length,at=[];let exact=false;
  for(let i=0;i+k<=ws.length;i++){
    let j=0;while(j<k&&hit(ws[i+j].n,Q.w[j],j===k-1,strict))j++;
    if(j===k){
      for(j=0;j<k;j++)at.push(i+j);
      /* đúng y từ đã gõ ("gan") xếp trên từ chỉ gần giống ("gắng") */
      if(Q.w.every((q,j)=>ws[i+j].n.q===q.q&&ws[i+j].n.t===q.t))exact=true;
      i+=k-1;
    }
  }
  if(at.length)return {phrase:true,exact,at};
  if(k===1)return null;
  const found=new Set();
  ws.forEach((w,i)=>{for(let j=0;j<k;j++)if(hit(w.n,Q.w[j],j===k-1,strict)){found.add(j);at.push(i);break}});
  /* từ lặp trong câu tìm ("từ từ") chỉ cần có mặt một lần */
  for(let j=0;j<k;j++)if(!found.has(j)&&!Q.w.some((x,i)=>found.has(i)&&x.f===Q.w[j].f))return null;
  return {phrase:false,at};
}

/* ---------- Tách nội dung thành từng đoạn (dùng cho cả chỉ mục lẫn lúc tô màu trên trang) ---------- */
const BLOCK='li,p,tr,h1,h2,h3,h4,h5,summary,caption,figcaption,div,section,details';
function blocks(root){
  const map=new Map(),doc=root.ownerDocument;
  const tw=doc.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,
    n=>n.nodeType===1&&/^(svg|script|style|button)$/i.test(n.nodeName)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT);
  let n;
  while((n=tw.nextNode())){
    const cell=/^T[DH]$/.test(n.nodeName),br=n.nodeName==='BR';
    if(n.nodeType===1&&!cell&&!br)continue;
    const el=(n.nodeType===1?n:n.parentElement).closest(BLOCK)||root;
    let b=map.get(el);if(!b)map.set(el,b={el,text:'',parts:[]});
    if(cell){if(b.text.trim())b.text+=' · '}
    else if(br)b.text+='\n';
    else{b.parts.push({node:n,at:b.text.length});b.text+=n.data}
  }
  return [...map.values()].filter(b=>b.text.trim());
}

/* ---------- Đọc dữ liệu các môn ---------- */
const parser=new DOMParser();
const grab=(html,name)=>{ // mảng viết sẵn trong chính các trang của web này
  const m=new RegExp('const '+name+'\\s*=\\s*(\\[[\\s\\S]*?\\n\\]);').exec(html);
  return m?new Function('return '+m[1])():null;
};
async function get(path){
  const r=await fetch(new URL(path,ROOT),{cache:'no-cache'});
  if(!r.ok)throw new Error(path+' '+r.status);
  return r.text();
}
function indexSubject(html){
  const items=[],DC=grab(html,'DC');
  const add=(it,kind,root)=>{for(const b of blocks(root))it.blocks.push({kind,text:b.text,ws:words(b.text)})};
  if(DC){
    for(const d of DC){
      const it={hash:'c'+d.n,label:'Câu '+d.n,blocks:[]};
      const doc=parser.parseFromString(`<h1>${d.q}</h1><section>${d.a}</section><div>${(d.nen||[]).map(k=>`<div><h3>${k.t}</h3>${k.h}</div>`).join('')}</div>`,'text/html');
      const [h,a,nen]=doc.body.children;
      it.title=h.textContent;add(it,'q',h);add(it,'a',a);add(it,'nen',nen);items.push(it);
    }
  }else{
    for(const s of parser.parseFromString(html,'text/html').querySelectorAll('main section')){
      const h=s.querySelector('h2');
      const it={hash:s.id,label:'Mục',title:h?h.textContent:'',blocks:[]};
      add(it,'s',s);items.push(it);
    }
  }
  return items;
}
let subjects=null,loading=null,failed=0;
function load(){
  if(loading)return loading;
  failed=0;
  return loading=(async()=>{
    try{
      if(!subjects)subjects=grab(await get('./'),'SUBJECTS').map(s=>({path:s.path,title:s.title,ws:words(s.title),here:samePage(s.path),items:null}));
      await Promise.all(subjects.filter(s=>!s.items).map(async s=>{
        try{s.items=indexSubject(await get(s.path))}catch(e){failed++;console.warn('Tìm kiếm:',e)}
        render();
      }));
    }catch(e){failed++;console.warn('Tìm kiếm:',e)}
    loading=null;render();
  })();
}

/* ---------- Tìm ---------- */
function search(Q,strict){
  const out=[];
  for(const s of subjects||[]){
    const res=[];
    for(const it of s.items||[]){
      const hits=[];
      for(const b of it.blocks){
        const m=match(b.ws,Q,strict);
        if(m)hits.push({b,m,score:(m.phrase?100:0)+(m.exact?70:0)+(b.kind==='q'?60:/^\d+[.)]|^[a-zđ]\)/i.test(b.text.trim())?12:0)+(b.kind==='nen'?0:6)});
      }
      if(!hits.length)continue;
      hits.sort((x,y)=>y.score-x.score);
      res.push({it,hits,score:hits[0].score+Math.min(hits.length,10)});
    }
    const name=match(s.ws,Q,strict);
    if(res.length||name){
      res.sort((x,y)=>y.score-x.score);
      out.push({s,res,name:!!name,score:(res[0]?res[0].score:0)+(name?40:0)});
    }
  }
  /* Có chỗ khớp nguyên cụm thì bỏ các chỗ chỉ khớp từ rời rạc cho đỡ nhiễu. */
  if(out.some(g=>g.res.some(r=>r.hits[0].m.phrase)))for(const g of out){
    g.res=g.res.filter(r=>(r.hits=r.hits.filter(h=>h.m.phrase)).length);
  }
  return out.filter(g=>g.res.length||g.name).sort((a,b)=>b.s.here-a.s.here||b.score-a.score);
}
/* Không đoạn nào đủ từ: tìm câu có đủ các từ nằm ở nhiều đoạn khác nhau. */
function searchLoose(Q,strict){
  const out=[];
  for(const s of subjects||[]){
    const res=[];
    for(const it of s.items||[]){
      const per=Q.w.map((w,j)=>it.blocks.find(b=>b.ws.some(x=>hit(x.n,w,j===Q.w.length-1,strict))));
      if(per.every(Boolean))res.push({it,score:1,hits:[...new Set(per)].slice(0,3).map(b=>({b,score:0,
        m:{at:b.ws.flatMap((x,i)=>Q.w.some((w,j)=>hit(x.n,w,j===Q.w.length-1,strict))?[i]:[])}}))});
    }
    if(res.length)out.push({s,res,score:1});
  }
  return out.sort((a,b)=>b.s.here-a.s.here);
}
function run(text){
  const Q=parseQuery(text);
  if(!Q.w.length)return null;
  /* Gõ có dấu thì ưu tiên đúng dấu; không thấy mới tìm bỏ dấu. */
  for(const st of Q.strict?[true,false]:[false]){
    let g=search(Q,st);
    if(!g.length&&Q.w.length>1)g=searchLoose(Q,st);
    if(g.length)return g;
  }
  return [];
}
function mark(text,ws,at,from,to){
  let h='',p=from;
  for(const i of at){const w=ws[i];if(w.s<p||w.e>to)continue;h+=esc(text.slice(p,w.s))+'<mark>'+esc(text.slice(w.s,w.e))+'</mark>';p=w.e}
  return (h+esc(text.slice(p,to))).replace(/<\/mark>(\s+)<mark>/g,'$1');
}
function snippet(h){
  const {text,ws}=h.b,first=ws[h.m.at[0]];
  let a=Math.max(0,first.s-50),z=Math.min(text.length,a+170);
  if(a){const w=ws.find(w=>w.s>=a);a=w?w.s:a}
  if(z<text.length){const w=ws.filter(w=>w.e<=z).pop();z=w?w.e:z}
  return (a?'… ':'')+mark(text,ws,h.m.at,a,z)+(z<text.length?' …':'');
}

/* ---------- Giao diện ---------- */
const ICON='<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>';
const css=document.createElement('style');
css.textContent=`
.tk-nut{position:fixed;right:max(14px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:40;display:flex;align-items:center;gap:8px;min-height:50px;padding:0 18px 0 15px;border:2px solid #fff;border-radius:999px;background:#0a5670;color:#fff;font:700 16.5px "Be Vietnam Pro",system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.35);cursor:pointer}
.tk{position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:17px/1.5 "Be Vietnam Pro",system-ui,sans-serif}
.tk[hidden]{display:none}
.tk *{box-sizing:border-box}
.tk-bar{flex:none;background:#0a5670;padding:calc(10px + env(safe-area-inset-top,0px)) max(12px,env(safe-area-inset-right,0px)) 10px max(12px,env(safe-area-inset-left,0px))}
.tk-row{display:flex;gap:8px;max-width:860px;margin:0 auto}
.tk input{flex:1;min-width:0;min-height:48px;padding:0 14px;border:0;border-radius:12px;background:#fff;color:#16211b;font:500 17px "Be Vietnam Pro",system-ui,sans-serif;-webkit-appearance:none;appearance:none}
.tk input::placeholder{color:#5d6b63}
.tk-dong{flex:none;min-height:48px;padding:0 14px;border:1.5px solid #ffffff99;border-radius:12px;background:none;color:#fff;font:700 16px "Be Vietnam Pro",system-ui,sans-serif;cursor:pointer}
.tk-kq{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding:14px max(12px,env(safe-area-inset-left,0px)) calc(40px + env(safe-area-inset-bottom,0px))}
.tk-in{max-width:860px;margin:0 auto}
.tk-tt{margin:0 0 10px;color:var(--mute);font-size:15.5px}
.tk-loc{width:100%;min-height:46px;margin:0 0 10px;padding:0 12px;border:1.5px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);font:600 16px "Be Vietnam Pro",system-ui,sans-serif}
.tk h2{margin:18px 0 8px;font-size:18px;line-height:1.3;color:var(--pri);text-transform:none;letter-spacing:0}
.tk h2 small{font-weight:500;font-size:14.5px;color:var(--mute)}
.tk-c{margin:0 0 10px;border:1px solid var(--line);border-radius:14px;background:var(--card);overflow:hidden}
.tk a{display:block;padding:11px 14px;color:var(--ink);text-decoration:none;overflow-wrap:anywhere}
.tk a+a{border-top:1px solid var(--line)}
.tk a:active{background:var(--pribg)}
@media (hover:hover){.tk a:hover{background:var(--pribg)}}
.tk-t{font-weight:700;line-height:1.4}
.tk-t b{color:var(--pri)}
.tk-d{font-size:16px}
.tk-d i{display:block;font-style:normal;font-weight:700;font-size:13.5px;color:var(--mute)}
.tk-them{width:100%;min-height:46px;border:1.5px solid var(--pri);border-radius:12px;background:none;color:var(--pri);font:700 16px "Be Vietnam Pro",system-ui,sans-serif;cursor:pointer}
.tk mark,mark.tk-m{background:#ffe27a;color:#16211b;border-radius:3px;padding:0 1px}
.tk-den{outline:3px solid #ffc928;outline-offset:3px;border-radius:6px}
.tk-mo{display:flex;align-items:center;gap:10px;width:100%;max-width:480px;min-height:54px;margin:0 0 16px;padding:0 16px;border:2px solid var(--pri);border-radius:14px;background:var(--card);color:var(--mute);font:500 17px "Be Vietnam Pro",system-ui,sans-serif;text-align:left;cursor:pointer}
.tk-mo svg{flex:none;color:var(--pri)}
.tk-nut:focus-visible,.tk-mo:focus-visible,.tk :focus-visible{outline:3px solid #ffd54a;outline-offset:2px}
.tk a:focus-visible{outline-offset:-3px}
@media print{.tk-nut,.tk{display:none!important}}`;
document.head.append(css);

const btn=document.createElement('button');
btn.className='tk-nut';btn.type='button';btn.innerHTML=ICON+'Tìm';btn.setAttribute('aria-label','Tìm kiếm trong tất cả các môn');
const box=document.createElement('div');
box.className='tk';box.hidden=true;box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','Tìm kiếm');
box.innerHTML='<div class="tk-bar"><form class="tk-row" action="#"><input type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Tìm bệnh, triệu chứng, thuốc…" aria-label="Nội dung cần tìm"><button type="button" class="tk-dong">Đóng</button></form></div><div class="tk-kq"><div class="tk-in"></div></div>';
document.body.append(btn,box);
const input=box.querySelector('input'),pane=box.querySelector('.tk-kq'),view=box.querySelector('.tk-in');
let filter='',open=new Set(),overflow='',back=null,shown=[];

function show(){
  if(!box.hidden)return;
  back=document.activeElement;overflow=document.body.style.overflow;document.body.style.overflow='hidden';
  box.hidden=false;btn.hidden=true;btn.style.display='none';
  if(!input.value)input.value=store.get(KEY)||'';
  input.focus();input.select(); // gọi ngay trong lúc chạm thì iPhone mới bật bàn phím
  load();render();
}
function hide(){
  if(box.hidden)return;
  box.hidden=true;btn.hidden=false;btn.style.display='';document.body.style.overflow=overflow;input.blur();
  if(back&&back.focus)back.focus({preventScroll:true});
}
const KIND={a:'Đáp án',nen:'Kiến thức nền',s:'Nội dung'};
function render(){
  if(box.hidden)return;
  const text=input.value.trim(),groups=run(text);shown=[];
  const err=failed&&!loading?`<p class="tk-tt">Chưa tải được ${subjects?failed+' môn':'dữ liệu'}. Bạn kiểm tra mạng rồi thử lại nhé.</p><button type="button" class="tk-them" data-lai>Thử lại</button>`:'';
  if(!groups){view.innerHTML='<p class="tk-tt">Tìm trong câu hỏi, đáp án và kiến thức nền của tất cả các môn. Gõ có dấu hay không dấu đều được.</p>'+err;return}
  const wait=loading?'Đang tải các môn…':'';
  if(!groups.length){view.innerHTML=`<p class="tk-tt" role="status">${wait||`Không tìm thấy “${esc(text)}”. Bạn thử từ ngắn hơn nhé.`}</p>`+err;return}
  if(filter&&!groups.some(g=>g.s.path===filter)&&!loading)filter='';
  const total=groups.reduce((n,g)=>n+g.res.length,0);
  let h=`<p class="tk-tt" role="status">Có ${total} câu, mục phù hợp trong ${groups.length} môn. ${wait}</p>`;
  if(groups.length>1)h+=`<select class="tk-loc" aria-label="Lọc theo môn"><option value="">Tất cả các môn (${total})</option>${groups.map(g=>`<option value="${esc(g.s.path)}"${g.s.path===filter?' selected':''}>${esc(g.s.title)} (${g.res.length})</option>`).join('')}</select>`;
  const link=(g,r,x,cls,inner)=>{shown.push({path:g.s.path,hash:r?r.it.hash:'',kind:x?x.b.kind:'',text:x?x.b.text:'',q:text});
    return `<a class="${cls}" data-i="${shown.length-1}" href="${esc(new URL(g.s.path,ROOT).href+(r&&r.it.hash?'#'+r.it.hash:''))}">${inner}</a>`};
  for(const g of groups){
    if(filter&&g.s.path!==filter)continue;
    h+=`<h2>${esc(g.s.title)}${g.s.here?' <small>(môn đang xem)</small>':''}</h2>`;
    if(g.name)h+=`<div class="tk-c">${link(g,null,null,'tk-t','Mở môn '+esc(g.s.title)+' ›')}</div>`;
    const all=filter||open.has(g.s.path)||groups.length===1;
    for(const r of all?g.res:g.res.slice(0,3)){
      const t=r.hits.find(x=>x.b.kind==='q');
      const title=t?mark(t.b.text,t.b.ws,t.m.at,0,t.b.text.length):esc(r.it.title);
      h+='<div class="tk-c">'+link(g,r,t,'tk-t',`<b>${r.it.label}${r.it.label==='Mục'?':':'.'}</b> ${title}`)
        +r.hits.filter(x=>x!==t).slice(0,2).map(x=>link(g,r,x,'tk-d',`<i>${KIND[x.b.kind]}</i>${snippet(x)}`)).join('')+'</div>';
    }
    if(!all&&g.res.length>3)h+=`<button type="button" class="tk-them" data-them="${esc(g.s.path)}">Xem thêm ${g.res.length-3} câu</button>`;
  }
  view.innerHTML=h+err;
}

/* ---------- Mở kết quả: tới đúng đoạn và tô vàng ---------- */
function clearMarks(){
  document.querySelectorAll('.tk-den').forEach(e=>e.classList.remove('tk-den'));
  document.querySelectorAll('mark.tk-m').forEach(m=>{const p=m.parentNode;m.replaceWith(...m.childNodes);p.normalize()});
}
function reveal(go){
  clearMarks();
  const root=go.kind==='q'?document.querySelector('#app .stem h1'):go.kind==='a'?document.querySelector('#app .sec'):go.kind==='nen'?document.querySelector('#app .nbody'):go.hash?document.getElementById(go.hash):document.querySelector('main');
  if(!root||!go.text)return;
  const b=blocks(root).find(b=>b.text===go.text);if(!b)return;
  for(let d=b.el.closest('details');d;d=d.parentElement&&d.parentElement.closest('details'))d.open=true;
  const Q=parseQuery(go.q),ws=words(b.text),m=(Q.strict&&match(ws,Q,true))||match(ws,Q,false);
  if(m)for(const p of b.parts.slice().reverse())for(const i of m.at.slice().reverse()){
    const s=Math.max(ws[i].s-p.at,0),e=Math.min(ws[i].e-p.at,p.node.data.length);
    if(s>=e)continue;
    const r=document.createRange();r.setStart(p.node,s);r.setEnd(p.node,e);
    const k=document.createElement('mark');k.className='tk-m';r.surroundContents(k);
  }
  if(go.kind!=='q'){b.el.classList.add('tk-den');b.el.scrollIntoView({block:'center'})}
}
function follow(go){
  const run=()=>requestAnimationFrame(()=>reveal(go));
  if(location.hash.slice(1)===go.hash)run();
  else{addEventListener('hashchange',run,{once:true});location.hash=go.hash}
}

btn.onclick=show;
document.addEventListener('click',e=>{if(e.target.closest('[data-tim]'))show()});
box.querySelector('.tk-dong').onclick=hide;
box.querySelector('form').onsubmit=e=>{e.preventDefault();input.blur()};
let timer;
input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{store.set(KEY,input.value);filter='';open.clear();pane.scrollTop=0;render()},120)});
view.addEventListener('change',e=>{if(e.target.matches('.tk-loc')){filter=e.target.value;pane.scrollTop=0;render()}});
view.addEventListener('click',e=>{
  if(e.target.closest('[data-lai]')){load();render();return}
  const more=e.target.closest('[data-them]');if(more){open.add(more.dataset.them);render();return}
  const a=e.target.closest('a[data-i]');if(!a)return;
  const go=shown[+a.dataset.i];
  if(samePage(go.path)){
    if(e.metaKey||e.ctrlKey||e.shiftKey)return;
    e.preventDefault();back=null;hide();if(go.hash||go.text)follow(go);
  }else if(!(e.metaKey||e.ctrlKey||e.shiftKey))store.set(KEY_GO,JSON.stringify(go));
});
/* Bắt phím trước trang môn, để Esc chỉ đóng ô tìm kiếm chứ không đóng câu đang đọc. */
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!box.hidden){e.stopPropagation();e.preventDefault();hide()}
  else if(e.key==='Tab'&&!box.hidden){
    const f=[...box.querySelectorAll('input,button,select,a')],i=f.indexOf(document.activeElement);
    if(e.shiftKey?i<=0:i===f.length-1){e.preventDefault();f[e.shiftKey?f.length-1:0].focus()}
  }
  else if(e.key==='/'&&box.hidden&&!/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.nodeName)){e.preventDefault();show()}
},true);
addEventListener('pageshow',e=>{if(e.persisted&&!box.hidden)hide()});

/* Vừa bấm một kết quả ở trang khác sang đây */
const saved=store.get(KEY_GO);store.del(KEY_GO);
if(saved){try{const go=JSON.parse(saved);if(samePage(go.path)&&location.hash.slice(1)===go.hash)(document.fonts?document.fonts.ready:Promise.resolve()).then(()=>reveal(go))}catch(e){}}
})();
