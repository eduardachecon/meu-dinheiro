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
  if(ehLista(lines))return parseOcrLista(lines);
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
    if((d.match(/[A-Za-zÀ-ú]/g)||[]).length<3){
      var pv=lines[i-1];
      if(pv&&!moneyOf(pv.text||'').length&&!dateOf(pv.text||'')){
        var pt=(pv.text||'').replace(/\s+/g,' ').trim(),pm2=pt.match(/parcela\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i);
        if(pm2&&+pm2[1]<=+pm2[2]&&!parc)parc={k:+pm2[1],n:+pm2[2]};
        d=pt.replace(/parcela\s*\d{1,2}\s*(?:\/|de)\s*\d{1,2}/ig,' ').replace(/^(?:oO|O|©|•|@|[^A-Za-zÀ-ú0-9]+)\s+/,'').replace(/\s+/g,' ').trim();
        conf2=Math.min(conf2,pv.conf==null?100:pv.conf);
      }
    }
    if((d.match(/[A-Za-zÀ-ú]/g)||[]).length<3)continue;
    var neg=(m.sign==='+');
    out.push({data:data||'',ano:ano||null,sinal:m.sign==='+'?'+':(m.sign?'-':''),desc:d,valor:neg?-m.v:m.v,parc:parc,conf:Math.round(conf2),secao:'ocr'});
    total+=neg?0:m.v;
  }
  return {itens:out,total:Math.round(total*100)/100};
}

/* print de tela de lista (app do Santander): descrição, data e valor em linhas separadas */
var SKIP2=/faturas|lan[cç]amentos|dessa fatura|vencimento|fechada|aberta|pagamento|resumo/i;
function letrasDe(t){var mon=moneyOf(t),r=t;mon.slice().reverse().forEach(function(x){r=r.slice(0,x.idx)+' '+r.slice(x.idx+x.len)});
  r=r.replace(/parcela\s*\d{1,2}\s*(?:de|\/)\s*\d{1,2}/ig,' ').replace(/\d{2}[\/.\-]\d{2}([\/.\-]\d{2,4})?/g,' ').replace(/R\s?\$/g,' ').replace(/[|_*•>»«<]+/g,' ').replace(/\s+/g,' ').trim();
  return r}
function ehLista(lines){var v=0,d=0;lines.forEach(function(l){var t=(l.text||'').trim();if(!t)return;var mon=moneyOf(t),r=letrasDe(t),L=(r.match(/[A-Za-zÀ-ú]/g)||[]).length;if(mon.length&&L<3)v++;if(!mon.length&&dateOf(t)&&L<3&&/\d{2}[\/.\-]\d{2}[\/.\-]\d{2,4}/.test(t))d++});return v>=2&&d>=2}
function parseOcrLista(lines){
  var out=[],desc=null,dconf=100,data=null,ano=null,parc=null,total=null,sum=0,cf=100;
  lines.forEach(function(l){
    var t=(l.text||'').replace(/\s+/g,' ').trim(),conf=l.conf==null?100:l.conf;if(!t)return;
    var pm=t.match(/parcela\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})/i);if(pm&&+pm[1]<=+pm[2])parc={k:+pm[1],n:+pm[2]};
    var mon=moneyOf(t),dt=dateOf(t),rest=letrasDe(t),L=(rest.match(/[A-Za-zÀ-ú]/g)||[]).length;
    if(mon.length&&L<3){
      var v=mon[mon.length-1].v;
      if(data&&desc){out.push({data:data,ano:ano,sinal:'-',desc:desc,valor:v,parc:parc,conf:Math.round(Math.min(conf,dconf,cf)),secao:'ocr'});sum+=v;desc=null;data=null;ano=null;parc=null;dconf=100;cf=100}
      else if(!out.length&&total==null){total=v;desc=null}
      return}
    if(mon.length&&L>=3&&!dt){if(!out.length&&total==null)total=mon[mon.length-1].v;desc=null;return}
    if(dt&&L<3){data=dt;ano=yearOf(t);cf=conf;return}
    if(L>=3){if(SKIP2.test(t))return;desc=rest;dconf=conf}
  });
  return {itens:out,total:Math.round(sum*100)/100,totalFatura:total};
}
/* nota / cupom fiscal fotografado */
function parseNota(lines){
  var tx=lines.map(function(l){return {t:(l.text||'').replace(/\s+/g,' ').trim(),conf:l.conf==null?100:l.conf}}).filter(function(x){return x.t});
  var data=null,ano=null;
  for(var i=0;i<tx.length&&!data;i++){var m=tx[i].t.match(/(\d{2})[\/.\-](\d{2})[\/.\-](\d{2,4})/);if(m&&+m[1]>=1&&+m[1]<=31&&+m[2]>=1&&+m[2]<=12){data=m[1]+'/'+m[2];ano=+m[3]<100?2000+ +m[3]:+m[3]}}
  var cand=[];
  tx.forEach(function(x,i){var mon=moneyOf(x.t);
    if(!mon.length){var re=/(?:^|[^\d.,])(\d{1,5})\.(\d{2})(?![\d])/g,mm;while((mm=re.exec(x.t)))mon.push({v:parseFloat(mm[1]+'.'+mm[2])})}
    var ehTot=/total|a pagar|valor pago|vl\.? ?tot/i.test(x.t)&&!/sub ?total|desconto|troco|itens|qtd/i.test(x.t);
    mon.forEach(function(m){if(m.v>0)cand.push({v:m.v,i:i,tot:ehTot&&!/troco|desconto/i.test(x.t)})})});
  var tots=cand.filter(function(c){return c.tot});
  var total=tots.length?Math.max.apply(null,tots.map(function(c){return c.v})):(cand.length?Math.max.apply(null,cand.map(function(c){return c.v})):null);
  var vals=[];cand.forEach(function(c){if(vals.indexOf(c.v)<0)vals.push(c.v)});vals.sort(function(a,b){return b-a});
  var local=null,lc=100;
  for(var j=0;j<Math.min(tx.length,10)&&!local;j++){var t=tx[j].t,L=(t.match(/[A-Za-zÀ-ú]/g)||[]).length,Dg=(t.match(/\d/g)||[]).length;
    if(L>=4&&Dg<=L&&!/cnpj|cpf|cupom|nota fiscal|fiscal|danfe|nfc|documento|consumidor|extrato|\bie\b|\bim\b|\brua\b|\bav\b|avenida|tel[: .]|via do|eletr[oô]nico/i.test(t)){local=t.replace(/[|_*•]+/g,' ').replace(/\s+/g,' ').trim();lc=tx[j].conf}}
  if(local)local=local.toLowerCase().replace(/(^|\s)([a-zà-ú])/g,function(m,a,b){return a+b.toUpperCase()});
  return {local:local,data:data,ano:ano,total:total,candidatos:vals.slice(0,6),conf:Math.round(lc),linhas:tx.length};
}
function loadScript(src){return new Promise(function(ok,err){var s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=function(){err(new Error('script '+src))};document.head.appendChild(s)})}
function toCanvas(file,nota){
  return (window.createImageBitmap?createImageBitmap(file):Promise.reject()).catch(function(){
    return new Promise(function(ok,err){var u=URL.createObjectURL(file),im=new Image();im.onload=function(){ok(im)};im.onerror=function(){err(new Error('imagem'))};im.src=u})
  }).then(function(img){
    var w=img.width,h=img.height,s=1;
    if(w<1600)s=1600/w;if(w*s>2200)s=2200/w;if(w*s*h*s>6000000)s=Math.sqrt(6000000/(w*h));
    var c=document.createElement('canvas');c.width=Math.round(w*s);c.height=Math.round(h*s);
    var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(img,0,0,c.width,c.height);
    var d=x.getImageData(0,0,c.width,c.height),p=d.data;
    if(nota){
      var hist=new Array(256).fill(0),n=0;
      for(var k=0;k<p.length;k+=4){var gg=Math.round(p[k]*.3+p[k+1]*.59+p[k+2]*.11);hist[gg]++;n++}
      var acc=0,lo=0,hi=255;for(var a=0;a<256;a++){acc+=hist[a];if(acc>=n*0.03){lo=a;break}}acc=0;for(var b2=255;b2>=0;b2--){acc+=hist[b2];if(acc>=n*0.25){hi=b2;break}}
      if(hi-lo<40){lo=0;hi=255}
      for(var i2=0;i2<p.length;i2+=4){var g2=p[i2]*.3+p[i2+1]*.59+p[i2+2]*.11;g2=(g2-lo)/(hi-lo);g2=g2<0?0:g2>1?1:g2;g2=255*Math.pow(g2,1.8);p[i2]=p[i2+1]=p[i2+2]=g2}
    }else{
    for(var i=0;i<p.length;i+=4){var g=p[i]*.3+p[i+1]*.59+p[i+2]*.11;g=255*Math.pow(g/255,2.6);p[i]=p[i+1]=p[i+2]=g}}
    x.putImageData(d,0,0);return c;
  });
}
var ARQS=['ocr-tesseract.min.js','ocr-worker.min.js','tesseract-core-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js','por.traineddata.gz'];
function etapa(e,n){e.etapa=n;return e}
async function ler(file,onProg,nota){
  var base=new URL('./',location.href).href,stage='verificando os arquivos do leitor';
  try{
    for(var i=0;i<ARQS.length;i++){var r0;try{r0=await fetch(base+ARQS[i],{method:'HEAD',cache:'no-store'})}catch(e){var er=new Error('sem conexão para baixar '+ARQS[i]);er.codigo='REDE';er.arquivo=ARQS[i];throw er}
      if(!r0.ok){var e2=new Error('arquivo não encontrado: '+ARQS[i]);e2.codigo='FALTA';e2.arquivo=ARQS[i];throw e2}}
    stage='carregando o leitor';
    if(!window.Tesseract)await loadScript(base+'ocr-tesseract.min.js');
    stage='abrindo a imagem';
    var canvas=await toCanvas(file,nota);
    stage='preparando o leitor de texto';
    return await reconhecer(canvas,base,onProg,function(s){stage=s},nota);
  }catch(e){e.etapa=e.etapa||stage;throw e}
}
async function reconhecer(canvas,base,onProg,setStage,nota){
  var worker=await window.Tesseract.createWorker('por',1,{workerPath:base+'ocr-worker.min.js',corePath:base,langPath:base,gzip:true,workerBlobURL:false,logger:function(m){if(onProg&&m&&m.status==='recognizing text')onProg(Math.round(m.progress*100))}});
  try{
    setStage('lendo o texto da imagem');
    var r=await worker.recognize(canvas);
    var ls=(r.data.lines||[]).map(function(l){return {text:l.text,conf:l.confidence}});
    api.ultimasLinhas=ls;
    return nota?parseNota(ls):parseOcrLines(ls);
  }finally{try{await worker.terminate()}catch(e){}}
}
var api={ler:ler,parseOcrLines:parseOcrLines,parseNota:parseNota};
if(typeof module!=='undefined')module.exports=api;else root.OcrFatura=api;
})(typeof window!=='undefined'?window:this);
