from parts import *
import accounts
import cases
import moderation
import requests
import public
assert len(frames)==49,len(frames)
assert [f['title'] for f in frames]==[x['title'] for x in EXPECTED]
