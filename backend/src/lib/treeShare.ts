import { pool } from "./db.js";

/**
 * 圣诞树分享后端（自建，替代 galaxy-christmas-tree 原版的 Supabase 通道）
 *
 * 协议与原版 tree-share Edge Function 对齐（TreeShare.js 的 request 层无缝切换）：
 *   begin   创建/续传分享会话        → { uploadedIds: string[] }
 *   upload  上传单张照片（JPEG dataUrl）→ {}
 *   finish  发布分享                → { shareId }
 *   read    按 shareId 读快照        → { snapshot: { greeting, blessing, themeId, photos: [{ url }] } }
 *   list    列出本浏览器的分享        → { shares: [...], cleanupPending: false }
 *   revoke  撤销分享/删除草稿        → {}
 *   retry-cleanup / clear  清理      → {}
 *
 * 照片以 JPEG dataUrl 存 MySQL（单张 ≤300KiB，个人站规模足够），全程不出自己的服务器。
 */

const SHARE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KEY64 = /^[a-f0-9]{64}$/i;
const UUID = SHARE_ID;
const MAX_PHOTOS = 25;

let tablesReady: Promise<void> | null = null;

function ensureTables(): Promise<void> {
  if (!tablesReady) {
    tablesReady = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS tree_shares (
          id INT AUTO_INCREMENT PRIMARY KEY,
          share_id CHAR(36) NOT NULL UNIQUE,
          browser_id CHAR(36) NOT NULL,
          management_key CHAR(64) NOT NULL,
          greeting TEXT,
          blessing TEXT,
          theme_id VARCHAR(64),
          status VARCHAR(16) NOT NULL DEFAULT 'draft',
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          KEY idx_browser (browser_id)
        ) DEFAULT CHARSET=utf8mb4
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS tree_share_photos (
          id INT AUTO_INCREMENT PRIMARY KEY,
          share_id CHAR(36) NOT NULL,
          file_id VARCHAR(32) NOT NULL,
          data_url MEDIUMTEXT NOT NULL,
          created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
          UNIQUE KEY uk_share_file (share_id, file_id)
        ) DEFAULT CHARSET=utf8mb4
      `);
    })().catch((err) => {
      tablesReady = null; // 失败允许下次重试
      throw err;
    });
  }
  return tablesReady;
}

export class TreeShareError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

type ShareRow = {
  share_id: string;
  browser_id: string;
  management_key: string;
  greeting: string | null;
  blessing: string | null;
  theme_id: string | null;
  status: string;
  updated_at: Date;
};

async function findShare(shareId: string): Promise<ShareRow | null> {
  const [rows] = await pool.query(
    "SELECT share_id, browser_id, management_key, greeting, blessing, theme_id, status, updated_at FROM tree_shares WHERE share_id = ?",
    [shareId]
  );
  return (rows as ShareRow[])[0] ?? null;
}

/** 校验浏览器身份（管理自己的分享：list/revoke 按身份归属） */
function requireIdentity(body: any): { browserId: string; browserKey: string } {
  const browserId = String(body.browserId ?? "");
  const browserKey = String(body.browserKey ?? "");
  if (!UUID.test(browserId) || !KEY64.test(browserKey)) {
    throw new TreeShareError("浏览器分享凭证无效，请清除站点数据后重试");
  }
  return { browserId, browserKey };
}

/** 校验分享归属 + 管理密钥（begin/upload/finish） */
function requireOwnership(share: ShareRow | null, body: any): ShareRow {
  const { browserId } = requireIdentity(body);
  const managementKey = String(body.managementKey ?? "");
  if (!share) throw new TreeShareError("分享会话不存在，请重新分享", 404);
  if (share.browser_id !== browserId || share.management_key !== managementKey || !KEY64.test(managementKey)) {
    throw new TreeShareError("分享凭证校验失败，请重新分享", 403);
  }
  if (share.status === "revoked") throw new TreeShareError("此分享链接已失效，请重新分享", 410);
  return share;
}

export async function handleTreeShare(body: any): Promise<unknown> {
  await ensureTables();
  const action = String(body?.action ?? "");

  if (action === "begin") {
    const shareId = String(body.shareId ?? "");
    if (!SHARE_ID.test(shareId)) throw new TreeShareError("分享链接无效，请重新分享");
    const manifest = body.manifest ?? {};
    const files: Array<{ fileId?: string }> = Array.isArray(manifest.files) ? manifest.files : [];
    const photos: Array<{ fileId?: string }> = Array.isArray(manifest.photos) ? manifest.photos : [];
    if (photos.length > MAX_PHOTOS) throw new TreeShareError(`最多选择 ${MAX_PHOTOS} 张照片`);

    const { browserId } = requireIdentity(body);
    const managementKey = String(body.managementKey ?? "");
    if (!KEY64.test(managementKey)) throw new TreeShareError("分享凭证无效，请重新分享");

    const existing = await findShare(shareId);
    if (existing) {
      // 续传：同一管理密钥的草稿允许继续
      if (existing.management_key !== managementKey || existing.browser_id !== browserId) {
        throw new TreeShareError("上传会话已关闭", 403);
      }
      if (existing.status === "revoked") throw new TreeShareError("此分享链接已失效，请重新分享", 410);
    } else {
      // blessing 是结构化对象（{to, lines[], from, fireworks}），序列化为 JSON 存储
      const blessing = typeof manifest.blessing === "object" && manifest.blessing !== null
        ? JSON.stringify(manifest.blessing).slice(0, 4000)
        : String(manifest.blessing ?? "").slice(0, 2000);
      await pool.query(
        "INSERT INTO tree_shares (share_id, browser_id, management_key, greeting, blessing, theme_id, status) VALUES (?, ?, ?, ?, ?, ?, 'draft')",
        [
          shareId,
          browserId,
          managementKey,
          String(manifest.greeting ?? "").slice(0, 500),
          blessing,
          String(manifest.themeId ?? "").slice(0, 64),
        ]
      );
    }

    // 仅接受 manifest 声明过的 fileId，杜绝任意文件名
    const allowed = new Set(files.map((f) => String(f.fileId ?? "")).filter(Boolean));
    const [rows] = await pool.query(
      "SELECT file_id FROM tree_share_photos WHERE share_id = ? AND file_id IN (?)",
      [shareId, allowed.size ? [...allowed] : [""]]
    );
    return { uploadedIds: (rows as Array<{ file_id: string }>).map((r) => r.file_id) };
  }

  if (action === "upload") {
    const shareId = String(body.shareId ?? "");
    const share = await findShare(shareId);
    requireOwnership(share, body);
    const fileId = String(body.fileId ?? "");
    const dataUrl = String(body.dataUrl ?? "");
    if (!/^photo-\d+$/.test(fileId)) throw new TreeShareError("照片标识无效");
    if (!dataUrl.startsWith("data:image/jpeg;base64,")) throw new TreeShareError("仅支持 JPEG 照片");
    const approxBytes = Math.floor((dataUrl.length - 23) * 3 / 4);
    if (approxBytes > 300 * 1024) throw new TreeShareError("单张照片不能超过 300KB");
    await pool.query(
      "INSERT IGNORE INTO tree_share_photos (share_id, file_id, data_url) VALUES (?, ?, ?)",
      [shareId, fileId, dataUrl]
    );
    return {};
  }

  if (action === "finish") {
    const shareId = String(body.shareId ?? "");
    const share = await findShare(shareId);
    requireOwnership(share, body);
    await pool.query("UPDATE tree_shares SET status = 'published' WHERE share_id = ?", [shareId]);
    return { shareId };
  }

  if (action === "read") {
    const shareId = String(body.shareId ?? "");
    if (!SHARE_ID.test(shareId)) throw new TreeShareError("分享链接无效，请扫描完整的二维码", 404);
    const share = await findShare(shareId);
    if (!share || share.status !== "published") {
      throw new TreeShareError("这份分享不存在或已失效", 404);
    }
    const [rows] = await pool.query(
      "SELECT file_id, data_url FROM tree_share_photos WHERE share_id = ? ORDER BY id",
      [shareId]
    );
    // photo.id 必须唯一：前端 PhotoWall.addPhoto 按 id 去重，缺 id 会导致只显示一张
    const photos = (rows as Array<{ file_id: string; data_url: string }>).map((r) => ({
      id: r.file_id,
      url: r.data_url,
    }));
    // blessing 存的是 JSON（结构化祝福），读回对象；旧数据是纯字符串则原样返回
    let blessing: unknown = share.blessing ?? "";
    if (typeof blessing === "string" && blessing.startsWith("{")) {
      try {
        blessing = JSON.parse(blessing);
      } catch {
        /* 保持字符串 */
      }
    }
    return {
      snapshot: {
        greeting: share.greeting ?? "",
        blessing,
        themeId: share.theme_id ?? "",
        photos,
      },
    };
  }

  if (action === "list") {
    const { browserId } = requireIdentity(body);
    const [rows] = await pool.query(
      "SELECT share_id, greeting, theme_id, status, updated_at, (SELECT COUNT(*) FROM tree_share_photos p WHERE p.share_id = s.share_id) AS photo_count FROM tree_shares s WHERE browser_id = ? AND status IN ('draft','published') ORDER BY updated_at DESC LIMIT 50",
      [browserId]
    );
    const shares = (rows as any[]).map((r) => ({
      shareId: r.share_id,
      kind: r.status === "published" ? "published" : "draft",
      greeting: r.greeting ?? "",
      themeId: r.theme_id ?? "",
      photoCount: Number(r.photo_count ?? 0),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
    return { shares, cleanupPending: false };
  }

  if (action === "revoke" || action === "clear" || action === "retry-cleanup") {
    const shareId = String(body.shareId ?? "");
    if (!shareId) return {};
    const { browserId } = requireIdentity(body);
    const share = await findShare(shareId);
    if (!share) return {};
    if (share.browser_id !== browserId) throw new TreeShareError("无权管理此分享", 403);
    await pool.query("UPDATE tree_shares SET status = 'revoked' WHERE share_id = ?", [shareId]);
    await pool.query("DELETE FROM tree_share_photos WHERE share_id = ?", [shareId]);
    return {};
  }

  throw new TreeShareError("未知的分享操作", 400);
}
