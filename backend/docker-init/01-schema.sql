-- docker-compose 首次启动时自动执行（MySQL 官方镜像约定）
CREATE DATABASE IF NOT EXISTS en_grammar CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE en_grammar;

-- chat_sessions：AI 助手对话会话（按用户隔离）
CREATE TABLE IF NOT EXISTS chat_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  title VARCHAR(100) NOT NULL DEFAULT '新对话',
  messages TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_user (user_id, updated_at)
);

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  notify_channel VARCHAR(10) NOT NULL DEFAULT 'none',
  wechat_sendkey VARCHAR(128) NOT NULL DEFAULT '',
  notify_email VARCHAR(100) NOT NULL DEFAULT '',
  UNIQUE KEY uk_username (username)
);

CREATE TABLE IF NOT EXISTS schedule (
  id INT AUTO_INCREMENT PRIMARY KEY,
  enabled TINYINT(1) DEFAULT 1,
  times VARCHAR(200) NOT NULL DEFAULT '09:00'
);

CREATE TABLE IF NOT EXISTS push_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tip_id VARCHAR(100) NOT NULL,
  tip_title VARCHAR(200) NOT NULL,
  push_date DATE NOT NULL,
  push_slot INT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_date_slot (push_date, push_slot)
);

CREATE TABLE IF NOT EXISTS tip_reviews (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tip_id VARCHAR(100) NOT NULL,
  tip_title VARCHAR(200) NOT NULL,
  push_date DATE NOT NULL,
  push_slot INT NOT NULL,
  result VARCHAR(10) NOT NULL,
  user_id INT DEFAULT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS learn_progress (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  learn_date DATE NOT NULL,
  current_index INT DEFAULT 0,
  UNIQUE KEY uk_user_date (user_id, learn_date)
);

CREATE TABLE IF NOT EXISTS daily_stats (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  stat_date DATE NOT NULL,
  total_count INT DEFAULT 5,
  passed_count INT DEFAULT 0,
  reviewed_count INT DEFAULT 0,
  UNIQUE KEY uk_user_date (user_id, stat_date)
);

CREATE TABLE IF NOT EXISTS quiz_results (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  tip_id VARCHAR(100) NOT NULL,
  push_date DATE NOT NULL,
  selected INT NOT NULL,
  is_correct TINYINT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_tip_date (user_id, tip_id, push_date),
  INDEX idx_user_date (user_id, push_date)
);


CREATE TABLE IF NOT EXISTS review_pushed (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  tip_id VARCHAR(100) NOT NULL,
  pushed_date DATE NOT NULL,
  last_pushed_at DATETIME NOT NULL,
  UNIQUE KEY uk_user_tip (user_id, tip_id),
  INDEX idx_user_date (user_id, pushed_date)
);

CREATE TABLE IF NOT EXISTS weekly_summaries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  week_start DATE NOT NULL,
  summary TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_week (user_id, week_start)
);

CREATE TABLE IF NOT EXISTS prompts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(50) NOT NULL,
  content TEXT NOT NULL,
  version INT NOT NULL DEFAULT 1,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_name (user_id, name)
);

CREATE TABLE IF NOT EXISTS prompt_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  name VARCHAR(50) NOT NULL,
  content TEXT NOT NULL,
  version INT NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_name (user_id, name, created_at)
);

CREATE TABLE IF NOT EXISTS daily_quotes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  quote_date DATE NOT NULL,
  quote VARCHAR(200) NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_date (user_id, quote_date)
);

CREATE TABLE IF NOT EXISTS diary_analyses (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  diary_date DATE NOT NULL,
  content TEXT NOT NULL,
  guidance VARCHAR(300) NOT NULL DEFAULT '',
  prompt_version INT NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_date (user_id, diary_date)
);

CREATE TABLE IF NOT EXISTS diaries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  diary_date DATE NOT NULL,
  content TEXT NOT NULL,
  mood VARCHAR(10) NOT NULL DEFAULT '',
  ai_analysis TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_date (user_id, diary_date)
);

CREATE TABLE IF NOT EXISTS chat_notes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_content (user_id, content(255)),
  INDEX idx_user (user_id, created_at)
);

CREATE TABLE IF NOT EXISTS note_strokes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  tip_id VARCHAR(100) NOT NULL,
  strokes TEXT NOT NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uk_user_tip (user_id, tip_id)
);

CREATE TABLE IF NOT EXISTS push_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  channel VARCHAR(10) NOT NULL,
  status VARCHAR(10) NOT NULL,
  error VARCHAR(500) NOT NULL DEFAULT '',
  duration_ms INT NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_user_time (user_id, created_at)
);
