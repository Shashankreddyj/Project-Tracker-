"""Builds supabase/seed_spreadsheet.sql from the Project Master Repository workbook.
Usage: python scripts/make-seed.py "Project_Master_Repository_Consolidated (3).xlsx"
No dates/owners exist in the workbook, so none are invented: projects start 'Planned', modules 'Not Started'."""
import html, re, sys, zipfile

src = sys.argv[1]
z = zipfile.ZipFile(src)
names = dict(zip(re.findall(r'<sheet [^>]*name="([^"]+)"', z.read('xl/workbook.xml').decode()), range(1, 99)))
names = {html.unescape(k): v for k, v in names.items()}

def col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group(0): n = n * 26 + ord(ch) - 64
    return n - 1

def sheet(i):
    x = z.read(f'xl/worksheets/sheet{i}.xml').decode()
    out = []
    for r in re.findall(r'<row[^>]*>(.*?)</row>', x, re.S):
        row = {}
        for m in re.finditer(r'<c r="([A-Z]+\d+)"[^>]*?(?:/>|>(.*?)</c>)', r, re.S):
            row[col(m.group(1))] = html.unescape(re.sub(r'<[^>]+>', '', m.group(2) or '')).strip()
        out.append(row)
    lo = min((min(r) for r in out if r), default=0)  # sheets may start at column B
    return [{k - lo: v for k, v in r.items()} for r in out]

# project metadata from "Projects & Modules"
meta, cur = {}, None
for row in sheet(names['Projects & Modules']):
    a = row.get(0, '')
    m = re.match(r'(PRJ-\d+)\s+(.*)', a)
    if m: cur = m.group(1); meta[cur] = {'title': m.group(2).strip()}; continue
    if cur and a in ('Project', 'Industry', 'Description') and 1 in row: meta[cur][a] = row[1]

# modules from "Raw Data"
raw = sheet(names['Raw Data'])
mods = {}
for row in raw[1:]:
    pr = row.get(0, '')
    m = re.match(r'(PRJ-\d+)\s+(.*)', pr)
    if not m or not row.get(2): continue
    mods.setdefault(m.group(1), []).append({'name': row[2], 'category': re.sub(r'^\d+\s+', '', row.get(5, '')) or None, 'std': row.get(6) or None, 'flow': row.get(9) or None})
    meta.setdefault(m.group(1), {'title': m.group(2).strip()})

q = lambda s: 'null' if s is None or s == '' else "'" + s.replace("'", "''") + "'"
lines = ['-- Optional seed generated from the Project Master Repository workbook (no dates/owners invented).',
         '-- Run in the Supabase SQL editor AFTER schema.sql. Safe to re-run: existing project codes are skipped.', 'begin;']
for code in sorted(meta):
    mm = meta[code]
    title = mm['title']
    name = title.split(' – ', 1)[-1] if ' – ' in title else title
    client = title.split(' – ', 1)[0] if ' – ' in title else None
    lines.append(f"insert into public.projects (project_code, name, description, category, client_or_unit) values ({q(code)}, {q(name[:200])}, {q(mm.get('Description') or mm.get('Project'))}, {q(mm.get('Industry'))}, {q(client)}) on conflict do nothing;")
    for n, mo in enumerate(mods.get(code, []), 1):
        lines.append(f"insert into public.modules (project_id, module_code, name, description, category, standard_module) select id, {q('M%02d' % n)}, {q(mo['name'][:200])}, {q(mo['flow'])}, {q(mo['category'])}, {q(mo['std'])} from public.projects where lower(project_code) = lower({q(code)}) on conflict do nothing;")
lines.append('commit;')
open('supabase/seed_spreadsheet.sql', 'w', encoding='utf8').write('\n'.join(lines) + '\n')
print(len(meta), 'projects,', sum(len(v) for v in mods.values()), 'modules')
