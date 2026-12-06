import mysql from "mysql2/promise";

// MySQL 连接池
// 连接池：预先建好几个连接复用，避免每次请求都新建（新建连接很慢）
// 配置从环境变量读，不写死（密钥不入代码）
export const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || "en_ai",
  password: process.env.DB_PASSWORD || "",
  database: process.env.DB_NAME || "en_grammar",
  waitForConnections: true,
  connectionLimit: 5, // 小项目 5 个够
  dateStrings: true, // DATE/DATETIME 读成字符串，避免转 JS Date 对象导致时区偏移
});
