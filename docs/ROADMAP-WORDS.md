# 单词书拓展方案（未来规划）

> 状态：规划中，暂未实施。当前聚焦语法内容。
> 创建时间：2026-12-07

## 背景

网站当前以语法推送为主。未来若增加单词书（四六级、考研、雅思等），本文档记录拓展方案，实施时直接参照。

## 一、语法与单词书的本质区别

| | 语法（现状） | 单词书（未来） |
|---|---|---|
| 一条内容 | 语法点（结构+用法+易错点） | 单词（拼写+释义+音标+例句） |
| 数量 | 有限（约百个核心点） | 大（四六级各 2000–5000） |
| 推送方式 | 每天一条，深讲 | 每天多个，速记 |
| 数据结构 | Markdown 自由文本 | 结构化字段（适合数据库） |
| 复习机制 | 不需要 | **必须**（间隔重复 SRS） |

核心区别：单词书的技术核心不是"推送"，是**间隔重复（SRS）**——根据用户记不记得，决定何时再推该词。

## 二、内容来源

| 来源 | 内容 | 协议 | 适合 |
|------|------|------|------|
| **ECDICT**（skywind3000/ECDICT） | 40 万词条，含释义/音标/词频/例句，**内置四六级分级** | MIT | 首选，直接有 CET4/CET6 标签 |
| 考研/四六级词表（GitHub 开源） | 纯词表+级别 | MIT/CC0 | 补充分级 |
| WordNet | 词汇语义关系（同义/反义） | 学术开放 | 联想记忆 |
| Free Dictionary API | 实时查释义/音标 | 免费无限 | 补充个别词 |

推荐 ECDICT：SQLite 文件，40 万词条，自带分级标签，免爬。

## 三、存储设计（MySQL）

```sql
CREATE TABLE words (
  id INT AUTO_INCREMENT PRIMARY KEY,
  word VARCHAR(100) NOT NULL,
  phonetic VARCHAR(100),
  definition TEXT,
  translation TEXT,
  pos VARCHAR(20),
  example TEXT,
  example_trans TEXT,
  freq INT,
  UNIQUE KEY uk_word (word)
);

CREATE TABLE word_books (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(20) NOT NULL,    -- cet4 / cet6 / kaoyan / ielts
  name VARCHAR(50) NOT NULL,
  UNIQUE KEY uk_code (code)
);

CREATE TABLE word_book_items (
  book_id INT NOT NULL,
  word_id INT NOT NULL,
  PRIMARY KEY (book_id, word_id)
);

CREATE TABLE word_reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  word_id INT NOT NULL,
  book_id INT NOT NULL,
  review_count INT DEFAULT 0,
  ease_factor FLOAT DEFAULT 2.5,  -- SM-2 难度系数
  next_review DATE NOT NULL,
  last_review DATE,
  UNIQUE KEY uk_user_word (user_id, word_id)
);
```

表说明：
- `words`：单词本体，一份词存一次
- `word_books` + `word_book_items`：多对多（一个词可属多本词书）
- `word_reviews`：每用户每词的复习状态，SRS 核心

## 四、间隔重复算法（SM-2）

```
用户看词自评：记得 / 模糊 / 忘了
  记得 → ease_factor 不变，间隔 ×2（2天→4天→8天）
  模糊 → ease_factor 略降，间隔 ×1.3
  忘了 → ease_factor 大降，间隔重置 1 天

cron 每天查 next_review <= 今天 的词，推给用户复习
```

## 五、接入现有架构（零改骨架，只加东西）

```
现有（语法）              新增（单词书）
──────────               ──────────
tips.ts 读 Markdown       words 模块读 MySQL
cron 推语法               cron 推"今日该复习的词"
/api/today               /api/words/today?book=cet4
/api/push-records         /api/words/reviews
首页                      /books 选词书、/words 复习
```

新接口：
- `GET /api/books` — 词书列表
- `GET /api/words/today?book=cet4` — 今日学+复习
- `POST /api/words/review` — 反馈记得/忘了

新前端页：
- `/books` — 选词书
- `/words` — 复习交互（记得/忘了按钮）

## 六、前提：用户系统

| 功能 | 需要用户系统 |
|------|-------------|
| 语法推送 | ❌ |
| 单词书浏览（纯看词表） | ❌ |
| 单词书背诵（SRS） | ✅ 必须 |

实施顺序：
1. 单词书浏览（不登录，看词表）—— 不依赖用户系统
2. 用户系统（登录）—— SRS 前提
3. 单词书背诵 + SRS —— 最终形态

## 七、实施步骤（未来做时参照）

1. 下载 ECDICT，导入四级词表到 `words` / `word_books` / `word_book_items`
2. 加 `/books` 浏览页（不登录）
3. 加用户系统（注册/登录）
4. 加 `word_reviews` + SM-2 算法 + `/words` 复习页
5. cron 扩展：除推语法外，也推用户今日该复习的词
