from parts import *
import proposals,editor,suggestions,archiving,schemas,photos,revocation
order={s['title']:i for i,s in enumerate(EXPECTED)}
frames.sort(key=lambda x:order[x['title']])
assert len(frames)==59,len(frames)
assert [f['title'] for f in frames]==[s['title'] for s in EXPECTED]
