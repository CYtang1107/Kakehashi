# Makes the small web copy of the story letters (0.7 MB instead of 4.4). From the repository folder:
#   pip install fonttools brotli
#   python apps/mobile/scripts/story-font.py
from fontTools import subset

SOURCE = 'node_modules/@expo-google-fonts/shippori-mincho/600SemiBold/ShipporiMincho_600SemiBold.ttf'
COPY = 'apps/mobile/assets/fonts/ShipporiMincho-600-web.woff2'

# Latin, punctuation, arrows, minus, kana, full-width forms
letters = [c for first, last in [(0x20, 0x17F), (0x2010, 0x203F), (0x2190, 0x2193), (0x2212, 0x2212), (0x3000, 0x30FF), (0xFF00, 0xFFEF)] for c in range(first, last + 1)]
# The 2,965 everyday kanji (JIS level 1)
letters += [ord(c) for row in range(0xB0, 0xD0) for cell in range(0xA1, 0xFF) for c in bytes([row, cell]).decode('euc_jp', 'ignore')]
# Rarer kanji, in words for the things and feelings kept in a family home
letters += [ord(c) for c in '炬絨毯簪笊鋏鑿袱帛箏笙襷袂裃褄擂俎螺鈿瑪瑙翡鼈珈琲梔梳棗榊橙檜櫃欅漉炙煖燗燵甕甑碾礬祠禿稽笈笥筐筵箒箋篝篩簞籃籐粧糠絆綴緞緻縁縅縞繡繻罐羞羹翅耀脛膠臈艾苧茣蓙莨菫葛葭蒟蒻蒲蓬蔦蕨藁蘭虔蛤蛭蜻蛉蝋蟬蟹衲衾袖袴裾褥襖襞訃詮誂諦譚貂貰賽踪躾轆轤逢鄙醬醪釉釦鈎鉋鉦銚鋤鋲錆錐錺鍬鍮鎧鏝鐺鑢鑵閂闇雛霰靄鞠韋頰饅饌驢髢鬘鬱魍鯛鰹鰻鱗鳶鴛鴦鵜鶯鸚鵡麵麴黴鼎齧龕儚儘傲叩呑哨喩噓嚙囲埃塡墨妣嬉孵屛彙徽忖恣悉慄慟憬懺戌抽拗摯撚攪昵曖杼毀沁滲潑濤爐狆珊瑚璧瓢癇皺瞼矜祓竈']

options = subset.Options()
options.flavor, options.layout_features = 'woff2', ['*']
font = subset.load_font(SOURCE, options)
small = subset.Subsetter(options)
small.populate(unicodes=letters)
small.subset(font)
subset.save_font(font, COPY, options)
