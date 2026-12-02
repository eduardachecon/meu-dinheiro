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
  return {mes:mes,itens:itens,estruturada:structured};
}
async function parse(pdfjsLib,data){
  var doc=await pdfjsLib.getDocument({data:data}).promise,pages=[];
  for(var n=1;n<=doc.numPages;n++){
    var p=await doc.getPage(n),v=p.getViewport({scale:1}),t=await p.getTextContent();
    pages.push({width:v.width,items:t.items.map(function(i){return {str:i.str,x:i.transform[4],y:i.transform[5]}})});
  }
  return parsePages(pages);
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
