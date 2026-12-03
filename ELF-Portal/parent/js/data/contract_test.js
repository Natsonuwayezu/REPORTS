const C = require('./contract.js');
const report = {"subjects":[{"max":100,"mark":44.6,"name":"Mathematics","color":1,"grade":"F","exam_max":50,"test_max":50,"exam_mark":null,"test_mark":44.6,"percentage":44.6},{"max":40,"mark":null,"name":"Creative Arts","color":8,"grade":"—","exam_max":20,"test_max":20,"exam_mark":null,"test_mark":null,"percentage":null}]};
const cases = {
 landing: {state:'ok', pin_enabled:false, records_available:true, student:{name:"UMUTUZO ERICA GAELLA",class_name:"PRIMARY 4",student_code:"STU-2025-0114",status:"Active",gender:"Female",date_of_birth:null,birthplace:null,nationality:null}},
 years: {state:'ok', years:[{academic_year:'2026-2027', terms:[{term:'1',available:true},{term:'annual',available:false}]}]},
 report: {state:'ok', academic_year:'2026-2027', term:'1', class_name:'PRIMARY 4', student:{name:'X',student_code:'STU-1'}, report, summary:{total_marks:257.5,max_marks:660,average:39,grade:'F',rank:1,class_size:28}, published_at:null, verification_code:null},
 details_realistic: {state:'ok', academic_year:'2026-2027', assessments:[{term:'1',assessment_name:'SSRE',assessment_type:'Welcoming Test',assessment_date:'2026-09-18',score:66,max_marks:70,rank:1,class_size:27,sort_order:0,subjects:{id:14,name:'SSRE',color:null,sort_order:6}}]},
 details_with_color: {state:'ok', academic_year:'2026-2027', assessments:[{term:'1',assessment_name:'SSRE',assessment_type:'Welcoming Test',assessment_date:'2026-09-18',score:66,max_marks:70,rank:1,class_size:27,sort_order:0,subjects:{id:14,name:'SSRE',color:6,sort_order:6}}]},
 details_color_as_string: {state:'ok', academic_year:'2026-2027', assessments:[{term:'1',assessment_name:'SSRE',assessment_type:'Quiz',assessment_date:null,score:66,max_marks:70,rank:null,class_size:null,sort_order:0,subjects:{id:14,name:'SSRE',color:'6',sort_order:6}}]},
 more_info: {state:'ok', masked:true, address:{address:null,province:'Western',district:'Rubavu',sector:'Rugerero',cell:'Gisa',village:'Shwemu'}, medical_insurance:null, guardians:[{id:59900115,type:'Father',name:'HAGABIMANA JEAN DAMANIE',is_primary:true,national_id:null,phone:null,email:null}]},
 my_requests: {state:'ok', requests:[]},
 annual_new_shape: {state:'ok', academic_year:'2026-2027', term:'annual', class_name:'PRIMARY 4', student:{name:'X',student_code:'S'}, report:{subjects:[{name:'Mathematics',group:'core',color:1,max:{test:50,exam:50,total:100},terms:{'1':{test:42.5,exam:40,total:82.5,percentage:82.5,grade:'A'},'2':{test:null,exam:null,total:null,percentage:null,grade:'—'},'3':{test:null,exam:null,total:null,percentage:null,grade:'—'}},annual:{test:42.5,exam:40,total:82.5,max:300,percentage:27.5,grade:'F'}}],terms:{'1':{total:410,max:600,percentage:68.3,rank:5,class_size:38}},annual:{total:895,max:1860,percentage:48.1,grade:'D',rank:34,class_size:38},conduct:null,second_sitting:null,decisions:{first:null,final:null}}, summary:{total_marks:895,max_marks:1860,average:48.1,grade:'D',rank:34,class_size:38}, published_at:'2027-07-01T00:00:00Z', verification_code:'ELF-AAAA-BBBB'},
};
for (const [name, resp] of Object.entries(cases)) {
  const action = name.startsWith("annual") ? "report" : (name.startsWith("more_info")||name.startsWith("my_requests") ? name.replace(/_(realistic|masked)$/,"") : name.split("_")[0]);
  const req = action==='report' ? {academic_year:'2026-2027', term: resp.term} : action==='details' ? {academic_year:'2026-2027', term:'1'} : undefined;
  const v = C.validateResponse(action, resp, req);
  console.log((v.valid ? 'PASS  ' : 'FAIL  ') + name + (v.valid ? '' : '  -> ' + v.errors.map(e => e.path + ' ' + e.code).join('; ')) + (v.warnings.length ? '   [warnings: ' + v.warnings.map(w=>w.code).join(',') + ']' : ''));
}
