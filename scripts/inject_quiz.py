#!/usr/bin/env python3
"""给全部语法 Markdown 注入 quiz 字段（幂等：已有 quiz 的跳过）"""
import yaml, glob, os, sys

QUIZ = {
"adverbs-manner": {"q": "She sings ___ in the music class.", "options": ["beautiful", "beautifully", "beauty", "beautifly"], "answer": 1, "explain": "修饰动词 sings 用副词 beautifully（形容词+ly）"},
"and-but-or": {"q": "I like tea ___ I don't like coffee.", "options": ["but", "so", "because", "or"], "answer": 0, "explain": "前后转折关系用 but"},
"articles": {"q": "He plays ___ piano every day.", "options": ["a", "an", "the", "/"], "answer": 2, "explain": "乐器名词前加 the：play the piano"},
"be-verb": {"q": "They ___ students.", "options": ["is", "are", "am", "be"], "answer": 1, "explain": "复数主语 they 用 are"},
"both-either-neither": {"q": "___ of the answers is correct.", "options": ["Both", "Either", "Neither", "All"], "answer": 2, "explain": "谓语是单数 is → neither（两者都不）；both/either 配复数或选择结构"},
"can-could-basic": {"q": "She ___ swim when she was four years old.", "options": ["can", "could", "will", "must"], "answer": 1, "explain": "过去的能力用 could"},
"causative": {"q": "I had my hair ___ yesterday.", "options": ["cut", "to cut", "cutting", "cuts"], "answer": 0, "explain": "have + 宾语 + 过去分词（have sth done 让某事被做）"},
"colors-clothes": {"q": "The ___ are on the table.", "options": ["blue pants", "blue pant", "blues pants", "a blue pants"], "answer": 0, "explain": "pants 是复数名词不加 a；颜色形容词放名词前"},
"comparatives": {"q": "This book is ___ than that one.", "options": ["more interesting", "most interesting", "interested", "interest"], "answer": 0, "explain": "多音节形容词比较级用 more + 原级"},
"concession": {"q": "___ it was raining heavily, we went out.", "options": ["Because", "Although", "If", "When"], "answer": 1, "explain": "让步'尽管'用 although"},
"conditionals": {"q": "If it ___ tomorrow, we will stay at home.", "options": ["rain", "rains", "rained", "will rain"], "answer": 1, "explain": "条件句从句用一般现在时表将来（主将从现），三单加 s"},
"conjunctions-because-if-when": {"q": "I stayed home ___ I was sick.", "options": ["but", "because", "so", "or"], "answer": 1, "explain": "原因'因为'用 because"},
"contrast-linkers": {"q": "He is smart; ___, he never studies hard.", "options": ["however", "therefore", "moreover", "otherwise"], "answer": 0, "explain": "前后语义转折，however'然而'（通常有逗号隔开）"},
"countable-uncountable": {"q": "There is ___ water in the bottle. We need more.", "options": ["a few", "many", "a little", "several"], "answer": 2, "explain": "water 不可数用 a little；a few/several 修饰可数复数"},
"defining-relative-clauses": {"q": "The man ___ is standing there is my uncle.", "options": ["which", "whom", "who", "whose"], "answer": 2, "explain": "先行词人、关系词在从句做主语 → who"},
"emphasis-cleft": {"q": "It was yesterday ___ I met her.", "options": ["when", "that", "which", "where"], "answer": 1, "explain": "强调句型 It is/was + 被强调部分 + that"},
"for-since-present-perfect": {"q": "I have lived here ___ 2010.", "options": ["for", "since", "from", "in"], "answer": 1, "explain": "since + 时间点（2010 是点）；for + 时间段"},
"future-perfect": {"q": "By next year, I ___ my degree.", "options": ["will finish", "will have finished", "am finishing", "finish"], "answer": 1, "explain": "by + 将来时间 → 将来完成时 will have done"},
"gerund-infinitive": {"q": "She enjoys ___ books in her free time.", "options": ["read", "to read", "reading", "reads"], "answer": 2, "explain": "enjoy 后接动名词 -ing"},
"going-to": {"q": "Look at the clouds! It ___ rain.", "options": ["will", "is going to", "would", "shall"], "answer": 1, "explain": "有现兆（乌云）的预测用 be going to"},
"have-got": {"q": "I ___ a new bike.", "options": ["am having", "have got", "has got", "having"], "answer": 1, "explain": "have got 表拥有（英式），主语 I 用 have"},
"imperatives": {"q": "___ quiet in the library, please.", "options": ["Is", "Be", "Are", "Being"], "answer": 1, "explain": "祈使句用动词原形 Be quiet!"},
"indirect-questions": {"q": "Do you know ___?", "options": ["where does he live", "where he lives", "where he does live", "he lives where"], "answer": 1, "explain": "间接疑问句用陈述语序（不倒装）：where he lives"},
"inversion": {"q": "Never ___ such a beautiful place.", "options": ["I have seen", "have I seen", "I saw", "did I seen"], "answer": 1, "explain": "否定词开头句子部分倒装：Never + 助动词 + 主语"},
"like-want": {"q": "I ___ to travel around the world.", "options": ["am liking", "like", "likes", "liking"], "answer": 1, "explain": "like 是状态动词一般不用进行时；主语 I 用 like"},
"mixed-conditionals": {"q": "If I ___ you, I would have accepted the offer.", "options": ["am", "was", "were", "be"], "answer": 2, "explain": "与现在事实相反的假设固定用 If I were you"},
"modal-deduction": {"q": "He ___ be at home; his car is still in the garage.", "options": ["must", "can't", "may", "should"], "answer": 0, "explain": "有证据（车在车库）的肯定推测用 must"},
"modals": {"q": "You ___ finish it today. Tomorrow is fine too.", "options": ["mustn't", "don't have to", "can't", "shouldn't"], "answer": 1, "explain": "don't have to = 不必；mustn't = 禁止"},
"much-many": {"q": "How ___ money do you have with you?", "options": ["many", "much", "few", "lots"], "answer": 1, "explain": "money 不可数用 much；how many 修饰可数"},
"noun-clauses": {"q": "I don't know ___ he will come tomorrow.", "options": ["that", "what", "if", "which"], "answer": 2, "explain": "'是否'引导宾语从句用 if/whether"},
"participle-clauses": {"q": "___ by the news, she couldn't say a word.", "options": ["Surprising", "Surprised", "Surprises", "To surprise"], "answer": 1, "explain": "人感到惊讶用 -ed：Surprised by...（逻辑主语是 she）"},
"passive-voice": {"q": "The bridge ___ two years ago.", "options": ["builds", "built", "was built", "is built"], "answer": 2, "explain": "过去时被动：was/were + 过去分词"},
"past-continuous": {"q": "When I arrived, they ___ dinner.", "options": ["had", "were having", "have", "has"], "answer": 1, "explain": "过去某时刻正在进行的动作用过去进行时"},
"past-perfect": {"q": "By the time we arrived, the movie ___.", "options": ["starts", "has started", "had started", "started"], "answer": 2, "explain": '过去"截止某时已完成"用过去完成时 had done'},
"phrasal-verbs-common": {"q": "Please ___ the new word in the dictionary.", "options": ["look at", "look up", "look for", "look after"], "answer": 1, "explain": "look up 查（词典）；look for 找；look after 照顾"},
"plurals": {"q": "I have two ___ in my box.", "options": ["boxs", "boxies", "boxes", "box"], "answer": 2, "explain": "以 x 结尾加 es：box → boxes"},
"possessives": {"q": "This is ___ book. That one is ___.", "options": ["your / your", "yours / your", "your / yours", "you / yours"], "answer": 2, "explain": "形容词性后接名词（your book）；名词性独立使用（yours）"},
"prepositions-place": {"q": "The cat is hiding ___ the table.", "options": ["under", "in", "at", "to"], "answer": 0, "explain": "方位'在…下面'用 under"},
"prepositions-time-place": {"q": "The meeting is ___ Monday morning.", "options": ["in", "at", "on", "by"], "answer": 2, "explain": "具体某天的早中晚用 on：on Monday morning"},
"present-continuous": {"q": "Listen! Someone ___ at the door.", "options": ["knocks", "knocked", "is knocking", "will knock"], "answer": 2, "explain": "Listen 提示正在发生 → 现在进行时"},
"present-perfect-continuous": {"q": "It ___ since morning. The streets are all wet.", "options": ["rains", "has been raining", "rained", "is raining"], "answer": 1, "explain": "since + 起点、强调持续到现在 → 现在完成进行时"},
"present-perfect-vs-past": {"q": "I ___ my keys, so I can't get into the house now.", "options": ["lose", "lost", "have lost", "am losing"], "answer": 2, "explain": "过去动作影响现在（进不了门）→ 现在完成时"},
"present-perfect": {"q": "She ___ to Beijing three times.", "options": ["has been", "went", "goes", "was"], "answer": 0, "explain": "次数（three times）+ 经历 → 现在完成时 have been"},
"present-simple-frequency": {"q": "We ___ have dinner at 6 o'clock, but yesterday we ate at 8.", "options": ["usually", "never", "already", "yet"], "answer": 0, "explain": "表示过去通常做的习惯性动作，用频率副词 usually"},
"quantifiers": {"q": "There are ___ apples left in the basket. We need to buy some.", "options": ["few", "little", "a little", "much"], "answer": 0, "explain": "可数复数 apples 用 few/little 系；带否定含义'没剩多少'用 few"},
"relative-clauses": {"q": "The book ___ I bought yesterday is very interesting.", "options": ["who", "which", "whose", "where"], "answer": 1, "explain": "先行词物、做宾语 → which/that"},
"reported-speech": {"q": "He said that he ___ very tired.", "options": ["is", "was", "has been", "be"], "answer": 1, "explain": "间接引语时态后退：is → was"},
"simple-past": {"q": "They ___ to the park last Sunday.", "options": ["go", "goes", "went", "will go"], "answer": 2, "explain": "last Sunday 过去时间 → 一般过去时 went"},
"simple-present": {"q": "She ___ to school every day.", "options": ["go", "goes", "going", "is go"], "answer": 1, "explain": "第三人称单数动词加 es：She goes"},
"since-for": {"q": "I haven't seen him ___ a long time.", "options": ["since", "for", "from", "during"], "answer": 1, "explain": "a long time 是时间段 → for"},
"so-such": {"q": "It was ___ a cold day that we stayed at home.", "options": ["so", "very", "such", "too"], "answer": 2, "explain": "such + a/an + 形容词 + 名词（such a cold day）"},
"some-any": {"q": "Would you like ___ tea?", "options": ["any", "some", "many", "much"], "answer": 1, "explain": "请求、希望对方接受的疑问句用 some"},
"subject-verb-agreement": {"q": "Neither the teacher nor the students ___ present.", "options": ["was", "were", "is", "has been"], "answer": 1, "explain": "neither...nor 就近原则，靠近的 students 是复数 → were"},
"subjunctive-mood": {"q": "The doctor suggested that he ___ earlier every night.", "options": ["sleeps", "sleep", "slept", "will sleep"], "answer": 1, "explain": "suggest 后 that 从句用动词原形（虚拟语气）"},
"there-be": {"q": "___ a book and two pens on the desk.", "options": ["Is", "Are", "Have", "Has"], "answer": 0, "explain": "there be 就近原则，靠近的 a book 是单数 → is"},
"this-these": {"q": "___ are my best friends.", "options": ["This", "That", "These", "Those"], "answer": 2, "explain": "friends 复数、近指 → these"},
"too-enough": {"q": "The coffee is ___ hot to drink.", "options": ["very", "too", "so", "enough"], "answer": 1, "explain": "too...to... 太…而不能…"},
"used-to": {"q": "He ___ smoke, but he quit last year.", "options": ["uses to", "used to", "is used to", "use to"], "answer": 1, "explain": "used to do 过去常常（已停止）；be used to doing 习惯于"},
"wh-questions": {"q": "___ is your birthday? — May 5th.", "options": ["What", "Where", "When", "Who"], "answer": 2, "explain": "问时间用 when"},
"will-future": {"q": "I ___ you as soon as I arrive.", "options": ["call", "called", "will call", "am calling"], "answer": 2, "explain": "as soon as 从句用现在时，主句用 will"},
"wish-if-only": {"q": "I wish I ___ fly like a bird.", "options": ["can", "could", "will", "am"], "answer": 1, "explain": "wish + 过去式表与现在相反的愿望：could"},
}

os.chdir(os.path.dirname(os.path.abspath(__file__)))
files = sorted(glob.glob("../backend/content/tips/*.md"))
injected = skipped = 0

for path in files:
    raw = open(path, encoding="utf-8").read()
    if raw.startswith("---"):
        end = raw.index("---", 3)
        fm_raw = raw[3:end]
        body = raw[end + 3:]
    else:
        print(f"SKIP(无frontmatter): {path}")
        continue
    fm = yaml.safe_load(fm_raw) or {}
    if "quiz" in fm:
        skipped += 1
        continue
    tid = fm.get("id")
    if tid not in QUIZ:
        print(f"!! 缺题目: {tid} ({path})")
        sys.exit(1)
    fm["quiz"] = QUIZ[tid]
    new_fm = yaml.dump(fm, allow_unicode=True, sort_keys=False, default_flow_style=False)
    open(path, "w", encoding="utf-8").write(f"---\n{new_fm}---{body}")
    injected += 1

print(f"完成: 注入 {injected} 条, 跳过 {skipped} 条, 共 {len(files)} 文件")
missing = set(QUIZ) - {f.split("/")[-1][:-3] for f in files}
# 用文件名核对不稳，改用 id 核对
