import re
NBSP='\u00a0'
NNBSP='\u202f'
def french_text(value):
    value=value.replace(NNBSP,NBSP)
    value=re.sub(r'(?<=\d)[ \u00a0]+(?=\d{3}\b)',NNBSP,value)
    value=re.sub(r'(?<=\d)[ \u00a0]*F\b',NBSP+'F',value)
    value=re.sub(r'[ \u00a0]+(?=F\b)',NBSP,value)
    value=value.replace('F CFA','F'+NBSP+'CFA')
    value=re.sub(r'[ \t\u00a0]*([!?;])',NBSP+r'\1',value)
    def colon(match):
        pos=match.end()-1
        previous=value[match.start()-1:match.start()]
        following=value[pos+1:pos+2]
        return ':' if previous.isdigit() and following.isdigit() else NBSP+':'
    value=re.sub(r'[ \t\u00a0]*:',colon,value)
    value=re.sub(r'(\d{1,2})[ \u00a0]+h\b',r'\1'+NBSP+'h',value)
    return value
def french_markup(html):
    blocks=[]
    def protect(match):
        blocks.append(match.group())
        return '<!--PRESERVED'+str(len(blocks)-1)+'-->'
    html=re.sub(r'<(script|style|svg)\b[\s\S]*?</\1>',protect,html,flags=re.I)
    html=re.sub(r'(?<=>)[^<>]+(?=<)',lambda m:french_text(m.group()),html)
    for i,block in enumerate(blocks):html=html.replace('<!--PRESERVED'+str(i)+'-->',block)
    return html
assert french_text('15 000 F CFA ! 18 h 08:40')=='15\u202f000\u00a0F\u00a0CFA\u00a0! 18\u00a0h 08:40'
