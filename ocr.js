/* Lê prints/fotos de fatura (OCR no próprio aparelho, nada é enviado). */
(function(root){
var SKIP=/total|saldo|limite|vencimento|pagamento m[ií]nimo|juros|fatura|resumo|data\s+descri/i;
var MONEY=/([+\-−–]?)\s*(?:R\s?\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?!\d)/g;
var DATE=/(?:^|[^\d])(\d{2})[\/.\-](\d{2})(?:[\/.\-](\d{2,4}))?(?!\d)/;
function validDate(m){var d=+m[1],mo=+m[2];return d>=1&&d<=31&&mo>=1&&mo<=12}
function moneyOf(t){var all=[],m;MONEY.lastIndex=0;while((m=MONEY.exec(t)))all.push({sign:m[1],v:parseFloat(m[2].replace(/\./g,'')+'.'+m[3]),idx:m.index,len:m[0].length});return all}
function dateOf(t){var m=t.match(DATE);return m&&validDate(m)?m[1]+'/'+m[2]:null}
function parseOcrLines(lines){
  var out=[],last=null,total=0;
  for(var i=0;i<lines.length;i++){
    var t=(lines[i].text||'').replace(/\s+/g,' ').trim(),conf=lines[i].conf==null?100:lines[i].conf;
    if(!t)continue;
    var mon=moneyOf(t);
    if(!mon.length||SKIP.test(t))continue;
    var m=mon[mon.length-1];
    var data=dateOf(t),conf2=conf;
    if(!data){var nx=lines[i+1];if(nx&&!moneyOf(nx.text||'').length&&dateOf(nx.text||'')){data=dateOf(nx.text);conf2=Math.min(conf,nx.conf==null?100:nx.conf)}}
    if(!data)data=last;else last=data;
    var parc=null,pm=t.match(/parcela\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
    if(pm&&+pm[1]<=+pm[2])parc={k:+pm[1],n:+pm[2]};
    var d=t;mon.slice().reverse().forEach(function(x){d=d.slice(0,x.idx)+' '+d.slice(x.idx+x.len)});
    d=d.replace(/parcela\s*\d{1,2}\s*(\/|de)\s*\d{1,2}/ig,' ').replace(/\d{2}[\/.\-]\d{2}([\/.\-]\d{2,4})?(\s+\d{2}:\d{2}(:\d{2})?)?/g,' ').replace(/R\s?\$/g,' ').replace(/[|_*•>»«]+/g,' ').replace(/\s+/g,' ').trim();
    if(!parc){var q=d.match(/\s(\d{1,2})\/(\d{1,2})$/);if(q&&+q[1]<=+q[2]&&+q[2]>=2){parc={k:+q[1],n:+q[2]};d=d.slice(0,q.index).trim()}}
    if((d.match(/[A-Za-zÀ-ú]/g)||[]).length<3)continue;
    var neg=(m.sign==='+');
    out.push({data:data||'',desc:d,valor:neg?-m.v:m.v,parc:parc,conf:Math.round(conf2),secao:'ocr'});
    total+=neg?0:m.v;
  }
  return {itens:out,total:Math.round(total*100)/100};
}
function loadScript(src){return new Promise(function(ok,err){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){err(new Error('script '+src))};document.head.appendChild(s)})}
function toCanvas(file){
  return (window.createImageBitmap?createImageBitmap(file):Promise.reject()).catch(function(){
    return new Promise(function(ok,err){var u=URL.createObjectURL(file),im=new Image();im.onload=function(){ok(im)};im.onerror=function(){err(new Error('imagem'))};im.src=u})
  }).then(function(img){
    var w=img.width,h=img.height,s=1;
    if(w<1600)s=1600/w;if(w*s>2600)s=2600/w;
    var c=document.createElement('canvas');c.width=Math.round(w*s);c.height=Math.round(h*s);
    var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
    var d=x.getImageData(0,0,c.width,c.height),p=d.data;
    for(var i=0;i<p.length;i+=4){var g=p[i]*.3+p[i+1]*.59+p[i+2]*.11;g=(g-128)*1.25+128;g=g<0?0:g>255?255:g;p[i]=p[i+1]=p[i+2]=g}
    x.putImageData(d,0,0);return c;
  });
}
async function ler(file,onProg){
  var base=new URL('ocr/',location.href).href;
  if(!window.Tesseract)await loadScript(base+'tesseract.min.js');
  var canvas=await toCanvas(file);
  var worker=await window.Tesseract.createWorker('por',1,{workerPath:base+'worker.min.js',corePath:base,langPath:base,gzip:true,workerBlobURL:false,logger:function(m){if(onProg&&m&&m.status==='recognizing text')onProg(Math.round(m.progress*100))}});
  try{
    var r=await worker.recognize(canvas);
    var ls=(r.data.lines||[]).map(function(l){return {text:l.text,conf:l.confidence}});
    return parseOcrLines(ls);
  }finally{try{await worker.terminate()}catch(e){}}
}
var api={ler:ler,parseOcrLines:parseOcrLines};
if(typeof module!=='undefined')module.exports=api;else root.OcrFatura=api;
})(typeof window!=='undefined'?window:this);
