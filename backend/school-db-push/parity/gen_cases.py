"""Generates random school scenarios and the Python tool's answers (cases.json) for run.mjs, which checks that compute.js gives identical reports.
Usage:  copy elf_sync.py next to this file (or set PYTHONPATH), then  python gen_cases.py  &&  node run.mjs"""
import json, random, sys
import elf_sync as E
random.seed(20261130)
scale=[{"grade":"A+","min_percentage":90},{"grade":"A","min_percentage":80},{"grade":"B","min_percentage":70},{"grade":"C","min_percentage":60},{"grade":"D","min_percentage":50},{"grade":"F","min_percentage":0},{"grade":"A+","min_percentage":90}]
TYPES=["Quiz","Assignment","Mid-term","Welcoming Test","Exam","Final Exam"]
cases=[]
for c in range(250):
    nsub=random.randint(2,7); nstu=random.randint(3,25)
    subs=[{"id":i+1,"name":f"S{i+1}","level":"Primary","mg_max":random.choice([50,40,20,10,90]),"ex_max":random.choice([50,40,20,10,90,0]),
           "sort_order":random.choice([i+1,i+1,0,None]),"is_active":random.choice([True,True,True,False,None]),
           "appears_only_post_midterm":random.choice([False,False,True])} for i in range(nsub)]
    stu=[{"id":i+1,"student_code":f"C{c}-{i+1}","class_id":1,"status":random.choice(["Active"]*9+["Inactive"]),"is_deleted":random.choice([False]*20+[True])} for i in range(nstu)]
    cls={"id":1,"name":"CLS","level":"Primary"}
    aid=0; marks={}; termass={"1":[],"2":[],"3":[]}
    for tn in ("1","2","3"):
        for s in subs:
            for _ in range(random.randint(0,6)):
                aid+=1; mx=random.choice([10,20,25,30,50,100])
                termass[tn].append({"id":aid,"subject_id":s["id"],"assessment_type":random.choice(TYPES+[None]),"assessment_name":f"A{aid}","max_marks":mx,"due_date":"2026-09-01"})
                for st in stu:
                    if random.random()<0.85:
                        marks[(aid,st["id"])]=random.choice([0,mx,round(random.uniform(0,mx),1),mx//2,round(random.uniform(0,mx),2)])
    cases.append({"cls":cls,"students":stu,"subjects":subs,"scale":scale,"marks":[[k[0],k[1],v] for k,v in marks.items()],
                  "term":termass["1"],"termass":termass,"exp_term":E.compute_class(cls,termass["1"],marks,stu,subs,scale),
                  "exp_ann":E.compute_annual_class(cls,termass,marks,stu,subs,scale,{"s2","s3"})})
json.dump(cases,open('cases.json','w')); print('cases',len(cases))
