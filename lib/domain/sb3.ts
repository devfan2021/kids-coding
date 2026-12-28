import { inflateRawSync } from "node:zlib";

/** 读取 zip 中的单个文件；.sb3 是 zip（project.json + 资源文件） */
function readZipEntry(data: Uint8Array, name: string): Uint8Array | null {
  if (data.byteLength < 22) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u16 = (o: number) => view.getUint16(o, true);
  const u32 = (o: number) => view.getUint32(o, true);

  // End of central directory：从文件尾部向前找到签名，最多回退 65557 字节
  let eocd = -1;
  const min = Math.max(0, data.byteLength - 65557);
  for (let i = data.byteLength - 22; i >= min; i--) {
    if (u32(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("不是有效的 zip 文件");

  const entries = u16(eocd + 10);
  const cdOffset = u32(eocd + 16);
  let p = cdOffset;
  for (let i = 0; i < entries; i++) {
    if (p + 46 > data.byteLength || u32(p) !== 0x02014b50) break;
    const method = u16(p + 10);
    const compressedSize = u32(p + 20);
    const nameLen = u16(p + 28);
    const extraLen = u16(p + 30);
    const commentLen = u16(p + 32);
    const localOffset = u32(p + 42);
    const entryName = new TextDecoder().decode(
      data.subarray(p + 46, p + 46 + nameLen),
    );
    if (entryName === name) {
      if (localOffset + 30 > data.byteLength || u32(localOffset) !== 0x04034b50) {
        throw new Error("zip 本地文件头损坏");
      }
      const localNameLen = u16(localOffset + 26);
      const localExtraLen = u16(localOffset + 28);
      const start = localOffset + 30 + localNameLen + localExtraLen;
      if (start + compressedSize > data.byteLength) throw new Error("zip 文件被截断");
      const compressed = data.subarray(start, start + compressedSize);
      if (method === 0) return compressed;
      if (method === 8) {
        return new Uint8Array(
          inflateRawSync(compressed, { maxOutputLength: 10 * 1024 * 1024 }),
        );
      }
      throw new Error(`不支持的 zip 压缩方式：${method}`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/** 从 .sb3 中解析 project.json；失败时抛出具可读性的错误 */
export function parseSb3Project(data: Uint8Array): unknown {
  const raw = readZipEntry(data, "project.json");
  if (!raw) throw new Error("缺少 project.json");
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    throw new Error("project.json 不是有效 JSON");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    !Array.isArray((parsed as { targets?: unknown }).targets)
  ) {
    throw new Error("project.json 结构无效（缺少 targets）");
  }
  return parsed;
}
