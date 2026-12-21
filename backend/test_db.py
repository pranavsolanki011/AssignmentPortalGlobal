from core.database import SessionLocal
from modules.auth.models import Programme, Department
db = SessionLocal()
progs = db.query(Programme).all()
for p in progs:
    print(f"Prog {p.name}: dept_id={p.department_id}")
depts = db.query(Department).all()
for d in depts:
    print(f"Dept {d.name}: id={d.id}")
