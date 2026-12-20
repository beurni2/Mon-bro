from parts import *
import setup,requests,offers,catalog,stock,reservations,counter,business_team
assert len(frames)==55,len(frames)
assert [x['title'] for x in frames]==[x['title'] for x in EXPECTED]
