from parts import *
import reservations,pickup,receipts,preferences
assert len(frames)==27
assert [x['title'] for x in frames]==[x['title'] for x in EXPECTED]
