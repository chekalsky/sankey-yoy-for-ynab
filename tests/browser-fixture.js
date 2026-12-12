(() => {
const requests=[];let png=null,csv=null;const original=URL.createObjectURL;
URL.createObjectURL=function(blob){if(blob.type==='image/png')png=blob;if(blob.type.startsWith('text/csv'))csv=blob;return original.call(URL,blob)};
HTMLAnchorElement.prototype.click=function(){};
sessionStorage.setItem('sankey-yoy.token',JSON.stringify({accessToken:'fictional-test-token',expiresAt:Date.now()+7200000}));
const categories=[{id:'home',name:'🏡 Home',category_group_id:'living',activity:-100000,internal:false,deleted:false,hidden:false},{id:'food',name:'🍎 Food | €400',category_group_id:'living',activity:-50000,internal:false,deleted:false,hidden:true}];
window.fetch=async (input,options)=>{
 const url=String(input);requests.push({url,method:options?.method||'GET'});let data;
 if(url==='/config.json')return new Response(JSON.stringify({clientId:'fictional-client'}));
 if(!url.startsWith('https://api.ynab.com/v1/'))throw Error('Unexpected request '+url);
 const plan={id:'fictional-plan',name:'Fictional household',first_month:'2023-01-01',last_month:'2026-12-01',currency_format:{iso_code:'EUR',decimal_digits:2}};
 if(url.endsWith('/plans'))data={plans:[plan],default_plan:plan};
 else if(url.endsWith('/categories'))data={category_groups:[{id:'living',name:'🏡 Living',internal:false,deleted:false,categories}]};
 else if(url.endsWith('/months'))data={months:[2023,2024,2025,2026].flatMap(y=>Array.from({length:12},(_,i)=>({month:`${y}-${String(i+1).padStart(2,'0')}-01`,deleted:false})))};
 else if(url.includes('/months/')){const month=url.split('/').at(-1),factor=Number(month.slice(0,4))-2022;data={month:{month,categories:categories.map(c=>({...c,activity:c.activity*factor}))}};}
 else throw Error('Unexpected endpoint '+url);
 return new Response(JSON.stringify({data}),{status:200,headers:{'Content-Type':'application/json'}});
};
let tries=0;
const poll=setInterval(async()=>{
 if(!document.getElementById('percent')){if(++tries>150){document.body.insertAdjacentHTML('beforeend','<pre>FAILED chart did not load</pre>');clearInterval(poll);}return;}
 clearInterval(poll);let count=0;const check=(ok,message)=>{if(!ok)throw Error(message);count++};
 try{
 const $=id=>document.getElementById(id);
 check($('cards').children.length===4,'All years loaded');
 $('categories').click();check(document.querySelectorAll('.category-name').length===2,'Hidden history preserved and names once');
 $('percent').click();check([...$('cards').querySelectorAll('.amount')].map(e=>e.textContent).join()==='100.0%,200.0%,300.0%,400.0%','Indexed annual totals');
 check(document.querySelector('.value').textContent==='66.7%','Category year share');
 check(!/€|EUR/.test($('chart').innerHTML+$('cards').innerHTML+$('filters').innerHTML),'No amounts in percentage DOM');
 $('chart').querySelector('.node').dispatchEvent(new PointerEvent('pointerenter',{clientX:500,clientY:300}));check(!$('tooltip').innerHTML.includes('€'),'No tooltip amount');
 $('download').click();check(csv&&!(await csv.text()).includes('€'),'Percentage CSV');
 $('export-png').click();for(let i=0;i<80&&!png;i++)await new Promise(r=>setTimeout(r,50));check(png?.type==='image/png','PNG generated');
 check(localStorage.length===0,'No local persistent storage');check([...requests].every(r=>r.method==='GET'),'Read-only requests');
 check(document.documentElement.scrollWidth<=innerWidth+1,'No viewport overflow');check($('chart-scroll').scrollHeight<=$('chart-scroll').clientHeight+1,'No chart scrolling');
 const buttons=[...document.querySelectorAll('button')];buttons.find(b=>b.textContent==='Disconnect and clear data').click();await new Promise(r=>setTimeout(r,50));check(!sessionStorage.getItem('sankey-yoy.token')&&!document.querySelector('#chart'),'Disconnect erases session and chart');
 const banner=document.createElement('p');banner.textContent='PASS '+count+' browser assertions, fictional records only';banner.style.cssText='padding:16px;background:#dff4e7;color:#172b44';document.body.prepend(banner);
 }catch(error){const banner=document.createElement('pre');banner.textContent='FAILED '+error.message;banner.style.cssText='color:red;padding:20px';document.body.prepend(banner);throw error;}
},100);
})();
