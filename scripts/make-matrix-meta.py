"""Builds supabase/seed_matrix_meta.sql (PRIVATE, git-ignored) from the Industry-Module-Matrix HTML:
module catalogue (17 categories / 55 standard modules), each project's industry vertical, 'confirm' flag, description and overall flow.
Usage: python scripts/make-matrix-meta.py "Industry-Module-Matrix_v1.0_2026-12-15.html" """
import io, json, re, sys
src = sys.argv[1]
s = io.open(src, encoding='utf8').read()
raw = max(re.findall(r'<script[^>]*>(.*?)</script>', s, re.S), key=len)
raw = raw[raw.index('window.__PMM_DATA=') + len('window.__PMM_DATA='):]
depth = 0; end = 0; instr = False; esc = False
for i, ch in enumerate(raw):
    if instr:
        if esc: esc = False
        elif ch == '\\': esc = True
        elif ch == '"': instr = False
        continue
    if ch == '"': instr = True
    elif ch == '{': depth += 1
    elif ch == '}':
        depth -= 1
        if depth == 0: end = i + 1; break
D = json.loads(raw[:end])
q = lambda v: 'null' if v is None or v == '' else "'" + str(v).replace("'", "''") + "'"
L = ['-- PRIVATE matrix metadata generated from the Industry-Module-Matrix HTML. Run after schema.sql + seed_spreadsheet.sql. Re-runnable.']
n = 0
for c in D['cats']:
    for k, m in enumerate(c['mods']):
        n += 1
        L.append(f"insert into public.standard_modules (name, category, sort_order, absorbs) values ({q(m['n'])}, {q(c['n'])}, {n}, {q(json.dumps(m['old'], ensure_ascii=False))}::jsonb) on conflict (name) do update set category = excluded.category, sort_order = excluded.sort_order, absorbs = excluded.absorbs;")
# the workbook and the HTML name a few modules differently; align the imported modules to the HTML catalogue
ALIAS = {'Reports, Dashboards & Analytics': ('Analytics', '17 Analytics')}
for old, (new, cat) in ALIAS.items():
    L.append(f"update public.modules set standard_module = {q(new)}, category = {q(cat)} where standard_module = {q(old)};")
seen = set()
for p in D['projects']:
    seen.add(p['id'])
    L.append(f"update public.projects set industry_vertical = {q(p['v'])}, vertical_to_confirm = {'true' if p.get('f') == 'n' else 'false'}, overall_flow = {q(p.get('flow'))}, description = coalesce({q(p.get('desc'))}, description) where project_code = {q(p['id'])};")
# projects present in the workbook but not in this HTML snapshot: best-fit vertical, flagged to confirm
EXTRA = {'PRJ-35': 'Printing and Packaging', 'PRJ-36': 'FMCG and Food Processing', 'PRJ-37': 'Engineering, Metals and Heavy Industries',
         'PRJ-38': 'Chemical and Process Manufacturing', 'PRJ-39': 'Building Materials and Construction'}
for code, v in EXTRA.items():
    if code not in seen:
        L.append(f"update public.projects set industry_vertical = {q(v)}, vertical_to_confirm = true where project_code = {q(code)} and industry_vertical is null;")
io.open('supabase/seed_matrix_meta.sql', 'w', encoding='utf8').write('\n'.join(L) + '\n')
print(n, 'catalogue modules,', len(D['projects']), 'projects from HTML,', len(EXTRA), 'extra projects flagged to confirm')
