export interface ParsedTikTokAccount {
  valid: boolean;
  handle: string;
  username: string;
  profileUrl: string;
  error?: string;
}

const ALLOWED_TIKTOK_HOSTS = new Set([
  'tiktok.com',
  'www.tiktok.com',
  'm.tiktok.com',
]);

const USERNAME_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._]{1,23}$/;

export function parseTikTokAccountInput(rawInput: string): ParsedTikTokAccount {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      handle: '',
      username: '',
      profileUrl: '',
      error: 'Vui lòng nhập ID TikTok (ví dụ: @ten_tai_khoan) hoặc đường dẫn trang cá nhân TikTok.',
    };
  }

  let candidate = trimmed;

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('://')) {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(trimmed);
    } catch {
      return {
        valid: false,
        handle: '',
        username: '',
        profileUrl: '',
        error: 'Đường dẫn TikTok không hợp lệ.',
      };
    }

    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      return {
        valid: false,
        handle: '',
        username: '',
        profileUrl: '',
        error: 'Chỉ chấp nhận đường dẫn https://www.tiktok.com/@id_tai_khoan.',
      };
    }

    if (!ALLOWED_TIKTOK_HOSTS.has(parsedUrl.hostname.toLowerCase())) {
      return {
        valid: false,
        handle: '',
        username: '',
        profileUrl: '',
        error: 'Đường dẫn phải thuộc tên miền tiktok.com chính thức.',
      };
    }

    const firstSegment = parsedUrl.pathname
      .split('/')
      .map((s) => s.trim())
      .filter(Boolean)[0];

    if (!firstSegment || !firstSegment.startsWith('@')) {
      return {
        valid: false,
        handle: '',
        username: '',
        profileUrl: '',
        error: 'Không tìm thấy @ID tài khoản trong đường dẫn TikTok.',
      };
    }

    candidate = firstSegment;
  } else if (trimmed.includes('/') || trimmed.includes(' ')) {
    return {
      valid: false,
      handle: '',
      username: '',
      profileUrl: '',
      error: 'ID TikTok không được chứa khoảng trắng hoặc ký tự đặc biệt.',
    };
  }

  const username = candidate.startsWith('@') ? candidate.slice(1) : candidate;
  if (!USERNAME_REGEX.test(username) || username.endsWith('.')) {
    return {
      valid: false,
      handle: '',
      username: '',
      profileUrl: '',
      error: 'ID TikTok chỉ gồm 2–24 ký tự chữ, số, dấu chấm hoặc gạch dưới (không kết thúc bằng dấu chấm).',
    };
  }

  const normalizedUsername = username.toLowerCase();
  return {
    valid: true,
    username: normalizedUsername,
    handle: `@${normalizedUsername}`,
    profileUrl: `https://www.tiktok.com/@${normalizedUsername}`,
  };
}

export function normalizeHandleCompare(handle: string): string {
  return handle.trim().replace(/^@+/, '').toLowerCase();
}
