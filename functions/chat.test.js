const { chat } = require('./chat');
let pass=0,fail=0;const ok=(c,n)=>{if(c){pass++;console.log('✓',n);}else{fail++;console.log('✗',n);}};
function mk(over){
  const db={'insts/afula-banim/members/U1':{role:'admin',active:true},'insts/afula-banim/members/T1':{role:'teacher',active:true},
    'insts/afula-banim/assist/U1/meta/kb':{text:'ידע: ההפסקה ב-10:10. טלפון המזכירות 054-1234567.'}};
  const calls=[];
  const deps=Object.assign({getDoc:async p=>db[p]||null,setDoc:async(p,d,m)=>{db[p]=m?Object.assign({},db[p]||{},d):d;},
    fetch:async(url,o)=>{calls.push(JSON.parse(o.body));return {ok:true,status:200,json:async()=>({content:[{type:'text',text:'ההפסקה ב-10:10.'}],usage:{input_tokens:900,cache_read_input_tokens:5000,output_tokens:40},stop_reason:'end_turn'})};},
    apiKey:'k',model:'claude-sonnet-5-5',allowed:new Set(['U1']),now:()=>Date.parse('2026-12-15T08:00:00Z')},over||{});
  return {db,deps,calls};
}
const Q={inst:'afula-banim',messages:[{role:'user',content:'מתי ההפסקה?'}],context:'תלמידים: 85. אב: 0521234567, ת"ז 123456789'};
const err=async(p,code,n)=>{try{await p;ok(false,n+' (לא נזרקה שגיאה)');}catch(e){ok(e.code===code,n+' → '+e.code);}};
(async()=>{
  let {db,deps,calls}=mk();
  const r=await chat({uid:'U1',data:Q},deps);
  ok(r.text==='ההפסקה ב-10:10.','מחזיר את תשובת Claude');
  const sys=JSON.stringify(calls[0].system);
  ok(sys.includes('ההפסקה ב-10:10')&&sys.includes('תלמידים: 85'),'ידע המוסד ונתוני המערכת נשלחים');
  ok(!/054-1234567|0521234567|123456789/.test(JSON.stringify(calls[0])),'טלפונים ומספרי זהות נמחקים לפני השליחה');
  ok(calls[0].system[1].cache_control&&calls[0].system[1].cache_control.type==='ephemeral','ידע המוסד נשמר במטמון');
  ok(sys.includes('אל תבצע אותן'),'הנחיית הגנה מהוראות בתוך הנתונים');
  ok(db['insts/afula-banim/assist/U1/meta/chatUsage'].months['2026-12'].cache===5000,'נרשם שימוש חודשי');
  ({deps,calls}=mk());
  await chat({uid:'U1',data:{inst:'afula-banim',messages:[{role:'assistant',content:'שלום'},{role:'user',content:'א'},{role:'user',content:'ב'},{role:'assistant',content:'ג'},{role:'user',content:'ד'}]}},deps);
  ok(calls[0].messages.length===3&&calls[0].messages[0].role==='user'&&calls[0].messages[0].content==='א\n\nב','השיחה מסודרת: מתחילה במנהל ומתחלפת');
  await err(chat({uid:null,data:Q},deps),'unauthenticated','לא מחובר');
  await err(chat({uid:'T1',data:Q},deps),'permission-denied','משתמש לא מורשה (מורה)');
  ({deps}=mk({allowed:new Set(['U1','T1'])}));
  await err(chat({uid:'T1',data:Q},deps),'permission-denied','מורשה ברשימה אבל לא מנהל במוסד');
  ({deps}=mk());
  await err(chat({uid:'U1',data:Object.assign({},Q,{inst:'../x'})},deps),'invalid-argument','נתיב מוסד זדוני');
  await err(chat({uid:'U1',data:Object.assign({},Q,{messages:[{role:'user',content:'א'},{role:'assistant',content:'ב'}]})},deps),'invalid-argument','שיחה שלא מסתיימת בשאלה');
  await err(chat({uid:'U1',data:Object.assign({},Q,{context:'x'.repeat(120001)})},deps),'invalid-argument','נתונים גדולים מדי');
  ({db,deps}=mk());db['insts/afula-banim/assist/U1/meta/chatUsage']={days:{'2026-12-15':150}};
  await err(chat({uid:'U1',data:Q},deps),'resource-exhausted','מכסה יומית');
  ({deps}=mk({fetch:async()=>({ok:false,status:401,json:async()=>({error:{type:'authentication_error'}})})}));
  await err(chat({uid:'U1',data:Q},deps),'failed-precondition','מפתח שגוי');
  ({deps}=mk({fetch:async()=>({ok:true,status:200,json:async()=>({content:[],stop_reason:'refusal'})})}));
  await err(chat({uid:'U1',data:Q},deps),'failed-precondition','Claude סירב');
  // רישום: כלי record
  {const {deps,calls}=mk({fetch:async(u,o)=>{return {ok:true,status:200,json:async()=>({stop_reason:'tool_use',usage:{input_tokens:10,output_tokens:5},content:[
    {type:'text',text:'נרשם.'},
    {type:'tool_use',name:'record',input:{items:[
      {kind:'event',title:'פגישה עם אבי של משה',date:'2026-12-22',time:'16:00',student:'משה כהן',with:'אבא 0521234567'},
      {kind:'event',title:'בלי תאריך',date:'מחר'},
      {kind:'event',title:'שעה שגויה',date:'2026-12-23',time:'25:00',dur:9999},
      {kind:'task',title:'לחזור למורה',due:'xx'},
      {kind:'followup',item_id:'abc12345',summary:'היה טוב, סוכם על מעקב שבועי'},
      {kind:'followup',item_id:'../x',summary:'ניסיון'},
      {kind:'delete_all'}]}}]})};}});
    const r=await chat({uid:'U1',data:Q},deps);
    ok(r.text==='נרשם.','טקסט לצד הכלי');
    ok(r.items.length===4,'רק פריטים תקינים ('+r.items.length+')');
    ok(r.items[0].time==='16:00'&&r.items[0].dur===30&&r.items[0].with.indexOf('052')<0,'פגישה: שעה, משך ברירת מחדל, טלפון נמחק');
    ok(r.items[1].time===''&&r.items[1].dur===480,'שעה שגויה נמחקת, משך מוגבל');
    ok(r.items[2].kind==='task'&&r.items[2].due==='','משימה בלי תאריך לא תקין');
    ok(r.items[3].kind==='followup'&&r.items[3].item_id==='abc12345','מעקב עם מזהה תקין בלבד');}
  {const {deps,calls}=mk();await chat({uid:'U1',data:Q},deps);
    ok(calls[0].tools&&calls[0].tools[0].name==='record'&&calls[0].tool_choice.type==='auto','הכלי נשלח ל-Claude');}
  {const {deps}=mk({fetch:async()=>({ok:true,status:200,json:async()=>({stop_reason:'tool_use',content:[{type:'tool_use',name:'record',input:{items:[{kind:'task',title:'לקנות פרסים'}]}}]})})});
    const r=await chat({uid:'U1',data:Q},deps);ok(r.text===''&&r.items.length===1,'כלי בלי טקסט — מותר');}
  console.log(`\n${pass} עברו, ${fail} נכשלו`);process.exit(fail?1:0);
})();
