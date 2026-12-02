/* Lê prints/fotos de fatura (OCR no próprio aparelho, nada é enviado). */
(function(root){
var SKIP=/total|saldo|limite|vencimento|pagamento m[ií]nimo|juros|fatura|resumo|data\s+descri/i;
var MONEY=/([+\-−–]?)\s*(?:R\s?\$\s*)?(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})(?!\d)/g;
var DATE=/(?:^|[^\d])(\d{2})[\/.\-](\d{2})(?:[\/.\-](\d{2,4}))?(?!\d)/;
function validDate(m){var d=+m[1],mo=+m[2];return d>=1&&d<=31&&mo>=1&&mo<=12}
function moneyOf(t){var all=[],m;MONEY.lastIndex=0;while((m=MONEY.exec(t)))all.push({sign:m[1],v:parseFloat(m[2].replace(/\./g,'')+'.'+m[3]),idx:m.index,len:m[0].length});return all}
function dateOf(t){var m=t.match(DATE);return m&&validDate(m)?m[1]+'/'+m[2]:null}
function yearOf(t){var m=t.match(DATE);if(!m||!validDate(m)||!m[3])return null;var y=+m[3];return y<100?2000+y:y}
function parseOcrLines(lines){
  var out=[],last=null,lastY=null,total=0;
  for(var i=0;i<lines.length;i++){
    var t=(lines[i].text||'').replace(/\s+/g,' ').trim(),conf=lines[i].conf==null?100:lines[i].conf;
    if(!t)continue;
    var mon=moneyOf(t);
    if(!mon.length||SKIP.test(t))continue;
    var m=mon[mon.length-1];
    var data=dateOf(t),ano=yearOf(t),conf2=conf;
    if(!data){var nx=lines[i+1];if(nx&&!moneyOf(nx.text||'').length&&dateOf(nx.text||'')){data=dateOf(nx.text);ano=yearOf(nx.text);conf2=Math.min(conf,nx.conf==null?100:nx.conf)}}
    if(!data){data=last;ano=lastY}else{last=data;lastY=ano}
    var parc=null,pm=t.match(/parcela\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
    if(pm&&+pm[1]<=+pm[2])parc={k:+pm[1],n:+pm[2]};
    var d=t;mon.slice().reverse().forEach(function(x){d=d.slice(0,x.idx)+' '+d.slice(x.idx+x.len)});
    d=d.replace(/parcela\s*\d{1,2}\s*(\/|de)\s*\d{1,2}/ig,' ').replace(/\d{2}[\/.\-]\d{2}([\/.\-]\d{2,4})?(\s+\d{2}:\d{2}(:\d{2})?)?/g,' ').replace(/R\s?\$/g,' ').replace(/[|_*•>»«]+/g,' ').replace(/\s+/g,' ').trim();
    if(!parc){var q=d.match(/\s(\d{1,2})\/(\d{1,2})$/);if(q&&+q[1]<=+q[2]&&+q[2]>=2){parc={k:+q[1],n:+q[2]};d=d.slice(0,q.index).trim()}}
    if((d.match(/[A-Za-zÀ-ú]/g)||[]).length<3)continue;
    var neg=(m.sign==='+');
    out.push({data:data||'',ano:ano||null,sinal:m.sign==='+'?'+':(m.sign?'-':''),desc:d,valor:neg?-m.v:m.v,parc:parc,conf:Math.round(conf2),secao:'ocr'});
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
    if(w<1600)s=1600/w;if(w*s>2200)s=2200/w;if(w*s*h*s>6000000)s=Math.sqrt(6000000/(w*h));
    var c=document.createElement('canvas');c.width=Math.round(w*s);c.height=Math.round(h*s);
    var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
    var d=x.getImageData(0,0,c.width,c.height),p=d.data;
    for(var i=0;i<p.length;i+=4){var g=p[i]*.3+p[i+1]*.59+p[i+2]*.11;g=255*Math.pow(g/255,2.6);p[i]=p[i+1]=p[i+2]=g}
    x.putImageData(d,0,0);return c;
  });
}
var ARQS=['ocr-tesseract.min.js','ocr-worker.min.js','tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js','por.traineddata.gz'];
function etapa(e,n){e.etapa=n;return e}
async function ler(file,onProg){
  var base=new URL('./',location.href).href,stage='verificando os arquivos do leitor';
  try{
    for(var i=0;i<ARQS.length;i++){var r0;try{r0=await fetch(base+ARQS[i],{method:'HEAD',cache:'no-store'})}catch(e){var er=new Error('sem conexão para baixar '+ARQS[i]);er.codigo='REDE';er.arquivo=ARQS[i];throw er}
      if(!r0.ok){var e2=new Error('arquivo não encontrado: '+ARQS[i]);e2.codigo='FALTA';e2.arquivo=ARQS[i];throw e2}}
    stage='carregando o leitor';
    if(!window.Tesseract)await loadScript(base+'ocr-tesseract.min.js');
    stage='abrindo a imagem';
    var canvas=await toCanvas(file);
    stage='preparando o leitor de texto';
    return await reconhecer(canvas,base,onProg,function(s){stage=s});
  }catch(e){e.etapa=e.etapa||stage;throw e}
}
async function reconhecer(canvas,base,onProg,setStage){
  var worker=await window.Tesseract.createWorker('por',1,{workerPath:base+'ocr-worker.min.js',corePath:base,langPath:base,gzip:true,workerBlobURL:false,logger:function(m){if(onProg&&m&&m.status==='recognizing text')onProg(Math.round(m.progress*100))}});
  try{
    setStage('lendo o texto da imagem');
    var r=await worker.recognize(canvas);
    var ls=(r.data.lines||[]).map(function(l){return {text:l.text,conf:l.confidence}});
    api.ultimasLinhas=ls;
    return parseOcrLines(ls);
  }finally{try{await worker.terminate()}catch(e){}}
}
var api={ler:ler,parseOcrLines:parseOcrLines};
if(typeof module!=='undefined')module.exports=api;else root.OcrFatura=api;
})(typeof window!=='undefined'?window:this);
