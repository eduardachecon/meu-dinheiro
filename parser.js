/* Lê o texto de uma fatura em PDF (no próprio aparelho) e devolve a lista de lançamentos. */
(function(root){
var MONEY=/^-?\d{1,3}(\.\d{3})*,\d{2}$|^-?\d+,\d{2}$/;
function num(s){return parseFloat(s.replace(/\./g,'').replace(',','.'))}
function lines(items,x0,x1){
  var its=items.filter(function(i){return i.str.trim()&&i.x>=x0&&i.x<x1});
  its.sort(function(a,b){return b.y-a.y||a.x-b.x});
  var out=[],cur=null;
  its.forEach(function(i){
    if(!cur||Math.abs(cur.y-i.y)>3){cur={y:i.y,its:[]};out.push(cur)}
    cur.its.push(i)});
  out.forEach(function(l){l.its.sort(function(a,b){return a.x-b.x})});
  return out;
}
function parseLine(l,x0){
  var its=l.its,text=its.map(function(i){return i.str.trim()}).join(' ').replace(/\s+/g,' ');
  var left=[],parc=null,money=[];
  its.forEach(function(i){
    var s=i.str.trim(),dx=i.x-x0;
    if(/^\d{2}\/\d{2}$/.test(s)&&dx>120){parc=s}
    else if(MONEY.test(s)&&dx>120){money.push(num(s))}
    else if(dx<=150&&!(/^\d$/.test(s)&&dx<30))left.push(s)});
  return {text:text,left:left.join(' ').replace(/\s+/g,' ').trim(),parc:parc,money:money};
}

/* ---------- leitor genérico (Nubank, Banco do Brasil e formatos parecidos) ---------- */
var MES3={JAN:1,FEV:2,MAR:3,ABR:4,MAI:5,JUN:6,JUL:7,AGO:8,SET:9,OUT:10,NOV:11,DEZ:12};
var MESRE='JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ';
var GM=/([−–-])?\s*R\$\s*(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})(?!\d)|([−–-])?\s*(\d{1,3}(?:\.\d{3})*|\d+),(\d{2})(?!\d)/g;
function moneyList(t){var out=[],m;GM.lastIndex=0;while((m=GM.exec(t))){var neg=!!(m[1]||m[4]),v=m[2]?(m[2].replace(/\./g,'')+'.'+m[3]):(m[5].replace(/\./g,'')+'.'+m[6]);out.push({neg:neg,v:parseFloat(v),idx:m.index,len:m[0].length,rs:!!m[2]})}return out}
function pad2(n){return (n<10?'0':'')+n}
function parseGenerico(pages){
  var txt=[];
  pages.forEach(function(pg){lines(pg.items,0,pg.width+1).forEach(function(l){var t=l.its.map(function(i){return i.str.trim()}).join(' ').replace(/R\s+\$/g,'R$').replace(/\s+/g,' ').trim();if(t)txt.push(t)})});
  var all=txt.join('\n'),itens=[];
  txt.forEach(function(t){
    var data=null,rest=null,m;
    if((m=t.match(/^(\d{2})\/(\d{2})(?:\/(\d{2,4}))?\s+(.*)$/))&&+m[1]<=31&&+m[2]<=12){data=m[1]+'/'+m[2];rest=m[4]}
    else if((m=t.match(new RegExp('^(\\d{1,2})\\s+('+MESRE+')\\.?\\s+(.*)$','i')))){data=pad2(+m[1])+'/'+pad2(MES3[m[2].toUpperCase()]);rest=m[3]}
    if(!data)return;
    var mon=moneyList(rest);if(!mon.length)return;
    var last=mon[mon.length-1];
    if(!last.rs&&!mon.some(function(x){return x.rs})&&mon.length>2)last=mon[0];
    var d=rest;mon.slice().reverse().forEach(function(x){d=d.slice(0,x.idx)+' '+d.slice(x.idx+x.len)});
    d=d.replace(/[•*·]{2,}\s*\d{4}/g,' ').replace(/\bfinal\s+\d{4}\b/ig,' ');
    var parc=null,pm=d.match(/parcela\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})/i)||d.match(/\((\d{1,2})\s*\/\s*(\d{1,2})\)/)||d.match(/\s(\d{1,2})\s*\/\s*(\d{1,2})\s*$/);
    if(pm&&+pm[1]>=1&&+pm[1]<=+pm[2]&&+pm[2]>=2){parc={k:+pm[1],n:+pm[2]};d=d.replace(pm[0],' ')}
    d=d.replace(/\s+[-–]\s*$/,'').replace(/\s+/g,' ').replace(/^[-–\s]+|[-–\s]+$/g,'').trim();
    if((d.match(/[A-Za-zÀ-ú]/g)||[]).length<2)return;
    if(/^pagamento/i.test(d)||/^(saldo|total)/i.test(d))return;
    itens.push({data:data,desc:d,valor:last.neg?-last.v:last.v,parc:parc,secao:'generico'});
  });
  var banco=/Nu Pagamentos|Nubank/i.test(all)?'Nubank':/Banco do Brasil|bb\.com\.br/i.test(all)?'Banco do Brasil':/Santander/i.test(all)?'Santander':null;
  var total=null,tm=all.match(/(?:Total a pagar|Total da fatura|Valor total da fatura|Saldo desta fatura|no valor de)\s*:?\s*R?\$?\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i);if(tm)total=num(tm[1]);
  var mes=null,pv=all.match(new RegExp('(\\d{1,2})\\s+('+MESRE+')\\s+a\\s+(\\d{1,2})\\s+('+MESRE+')','i')),venc=all.match(new RegExp('(?:vencimento|FATURA)\\D{0,20}(\\d{1,2})\\s+('+MESRE+')\\s+(20\\d{2})','i'));
  if(pv&&venc){var fd=+pv[3],fm=MES3[pv[4].toUpperCase()],vm=MES3[venc[2].toUpperCase()],y=+venc[3];if(fm>vm+1)y--;if(fd<=1){fm--;if(fm<1){fm=12;y--}}mes=y+'-'+pad2(fm)}
  return {mes:mes,itens:itens,estruturada:itens.length>0,banco:banco,totalFatura:total};
}
function parsePages(pages){
  var itens=[],mes=null,fullText='',structured=false,lastDate=null,all=[];
  pages.forEach(function(pg){
    var cols=[[0,pg.width*0.5,0],[pg.width*0.5,pg.width+1,pg.width*0.5]];
    cols.forEach(function(c){
      var section=null;
      lines(pg.items,c[0],c[1]).forEach(function(l){
        var p=parseLine(l,c[2]);fullText+=' '+p.text;
        if(/^Pagamento e Demais Créditos/i.test(p.left)){section='cred';structured=true;return}
        if(/^Parcelamentos$/i.test(p.left)){section='parc';structured=true;return}
        if(/^Despesas$/i.test(p.left)){section='desp';structured=true;return}
        if(/^VALOR TOTAL/i.test(p.left)){section=null;return}
        var m=p.left.match(/^(\d{2}\/\d{2})\s+(.+)$/);
        if(!m&&/^IOF DESPESA NO EXTERIOR/i.test(p.left)&&p.money.length&&lastDate){m=[0,lastDate,p.left]}
        if(!m||!p.money.length)return;
        var it={data:m[1],desc:m[2].trim(),valor:p.money[0],parc:null,secao:section};
        if(p.parc){var q=p.parc.split('/');it.parc={k:+q[0],n:+q[1]}}
        lastDate=m[1];all.push(it);
      });
    });
  });
  itens=all.filter(function(it){return structured?it.secao:true});
  itens=itens.filter(function(it){return it.valor!==0&&!/^PAGAMENTO( DE FATURA)?/i.test(it.desc)});
  var r=fullText.match(/Esta Fatura\s+(\d{2})\/(\d{2})\/(\d{2})\s+a\s+(\d{2})\/(\d{2})\/(\d{2})/);
  if(r)mes='20'+r[6]+'-'+r[5];
  var res={mes:mes,itens:itens,estruturada:structured};
  var tt=fullText.match(/(?:Saldo Desta Fatura|Total a Pagar)\s*R?\$?\s*(\d{1,3}(?:\.\d{3})*,\d{2})/i);if(tt)res.totalFatura=num(tt[1]);
  if(/Santander/i.test(fullText))res.banco='Santander';
  if(!structured||!itens.length){var g=parseGenerico(pages);if(g.itens.length||!itens.length){if(!g.mes)g.mes=mes;return g}}
  return res;
}
async function parse(pdfjsLib,data){
  var doc=await pdfjsLib.getDocument({data:data}).promise,pages=[];
  for(var n=1;n<=doc.numPages;n++){
    var p=await doc.getPage(n),v=p.getViewport({scale:1}),t=await p.getTextContent();
    pages.push({width:v.width,items:t.items.map(function(i){return {str:i.str,x:i.transform[4],y:i.transform[5]}})});
  }
  var res=parsePages(pages);res.ehExtrato=/EXTRATO DE CONTA|DETALHE DOS MOVIMENTOS/i.test(pages.map(function(p){return p.items.map(function(i){return i.str}).join(' ')}).join(' '));res.semTexto=pages.reduce(function(n,p){return n+p.items.filter(function(i){return i.str.trim()}).length},0)<20;return res;
}

/* ---------- extrato de conta (PDF) ---------- */
var EM=/-?\s?R\$\s?\d{1,3}(?:\.\d{3})*,\d{2}|-?\s?R\$\s?\d+,\d{2}/g;
function emNum(t){var neg=/^-/.test(t.trim());var n=parseFloat(t.replace(/[^\d,]/g,'').replace(',','.'));return neg?-n:n}
function parseExtratoPages(pages){
  var txt=[];
  pages.forEach(function(pg){lines(pg.items,0,pg.width+1).forEach(function(l){var t=l.its.map(function(i){return i.str.trim()}).join(' ').replace(/R\s+\$/g,'R$').replace(/\s+/g,' ').trim();if(t)txt.push(t)})});
  var rows=[],prev=null,resumo=null;
  var HEAD=/^(Data\s|DETALHE|EXTRATO|Ag[eê]ncia|Per[ií]odo|Nome:|Saldo inicial|(Segunda|Ter[cç]a|Quarta|Quinta|Sexta|S[aá]bado|Domingo),|\d+\/\d+$)/i;
  for(var i=0;i<txt.length;i++){
    var t=txt[i];
    var four=t.match(EM);
    if(!/^\d{2}\/\d{2}\/\d{4}/.test(t)&&four&&four.length===4&&/^R\$/.test(t)){resumo={entradas:emNum(four[1]),saidas:emNum(four[2])};prev=null;continue}
    if(HEAD.test(t)){prev=null;continue}
    var m=t.match(/^(\d{2}\/\d{2}\/\d{4})\s*(.*)$/);
    if(m){
      var mon=m[2].match(EM);if(!mon||!mon.length){continue}
      var inline=m[2].replace(EM,' ').replace(/\s+/g,' ').trim(),label,nome='';
      if(inline){label=inline}
      else{label=prev||'';var nx=txt[i+1];if(nx&&!/^\d{2}\/\d{2}\/\d{4}/.test(nx)&&!HEAD.test(nx)&&!nx.match(EM)){nome=nx;i++}}
      rows.push({data:m[1],label:label,nome:nome,valor:emNum(mon[0])});prev=null;
    }else prev=t;
  }
  return {itens:rows,resumo:resumo};
}
async function parseExtrato(pdfjsLib,data){
  var doc=await pdfjsLib.getDocument({data:data}).promise,pages=[];
  for(var n=1;n<=doc.numPages;n++){
    var p=await doc.getPage(n),v=p.getViewport({scale:1}),t=await p.getTextContent();
    pages.push({width:v.width,items:t.items.map(function(i){return {str:i.str,x:i.transform[4],y:i.transform[5]}})});
  }
  return parseExtratoPages(pages);
}
var api={parse:parse,parsePages:parsePages,parseExtrato:parseExtrato,parseExtratoPages:parseExtratoPages};
if(typeof module!=='undefined')module.exports=api;else root.FaturaParser=api;
})(typeof window!=='undefined'?window:this);
