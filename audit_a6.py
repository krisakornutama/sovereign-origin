import re, pathlib
root = pathlib.Path('sovereign-os/core-api/src')
adm = re.compile(r'SUPERADMIN|ผู้ดูแล|admin-only|เฉพาะผู้ดูแล', re.I)
rows = []
for f in sorted(root.rglob('*.ts')):
    if 'test' in f.name or 'scripts' in str(f) or 'seed' in f.name:
        continue
    txt = f.read_text(encoding='utf-8', errors='ignore')
    for m in re.finditer(r"(router|app)\.(get|post|put|patch|delete|use)\s*\(", txt):
        start = m.start()
        seg = txt[start:start+700]
        comment_before = txt[max(0, start-500):start]
        if adm.search(comment_before) or 'SUPERADMIN' in seg[:350] or 'requireRole' in seg[:350]:
            if 'requireRole' in seg[:450]:
                verdict = 'GUARDED'
            elif 'SUPERADMIN' in seg[:450]:
                verdict = 'INLINE-CHECK?'
            else:
                verdict = 'NO-GUARD-IN-450'
            rows.append((str(f.relative_to(root)), txt[:start].count('\n')+1, m.group(0), verdict, seg.splitlines()[0][:110]))
for r in rows:
    print(r)
print('TOTAL', len(rows))
print('SUSPECT', [r for r in rows if r[3] != 'GUARDED'])
