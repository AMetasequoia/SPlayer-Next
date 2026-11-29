import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRecommendPlaylists, fetchSeedTracks } from "./netease";

const call = vi.hoisted(() => vi.fn());
vi.mock("@/apis/netease", () => ({
  neteaseCall: call,
  netease: new Proxy({}, { get: (_target, name) => (params: unknown) => call(name, params) }),
}));

/** 构造真实百科相似歌曲块的响应形状 */
const summary = (ids: string[]) => ({
  code: 200,
  data: {
    blocks: [
      {
        code: "SONG_PLAY_ABOUT_SIMILAR_SONG",
        creatives: [{ resources: ids.map((resourceId) => ({ resourceId })) }],
      },
    ],
  },
});

beforeEach(() => call.mockReset());

describe("首页网易云相似歌曲", () => {
  it("只读取百科摘要和限制为六首的详情，去掉种子、无效 ID 和重复，保留原顺序", async () => {
    call.mockResolvedValueOnce(
      summary(["10", "12", "11", "12", "0", "abc", "9007199254740993", "13", "14", "15", "16"]),
    );
    call.mockResolvedValueOnce({
      code: 200,
      songs: [
        { id: 11, name: "后一首" },
        { id: 12, name: "前一首", al: { id: 1, name: "专辑", picUrl: "file:///private" } },
        {
          id: "9007199254740993",
          name: "精确 ID",
          al: { id: 2, name: "封面", picUrl: "https://example.com/cover.jpg" },
        },
        { id: 99, name: "未请求" },
      ],
    });
    const result = await fetchSeedTracks("10");
    expect(call.mock.calls).toEqual([
      ["song_wiki_summary", { id: "10" }],
      ["song_detail", { ids: "12,11,9007199254740993,13,14,15" }],
    ]);
    expect(result.map((track) => track.id)).toEqual(["12", "11", "9007199254740993"]);
    expect(result[0].cover).toBeUndefined();
    expect(result[0].coverOriginal).toBeUndefined();
    expect(result[0].album?.cover).toBeUndefined();
    expect(result[2].cover).toBe("https://example.com/cover.jpg?param=300y300");
  });
  it.each(["0", "-1", "", "xxx"])("非法种子 %s 不发平台请求", async (id) => {
    expect(await fetchSeedTracks(id)).toEqual([]);
    expect(call).not.toHaveBeenCalled();
  });
  it("相似列表为空时不请求歌曲详情", async () => {
    call.mockResolvedValueOnce(summary(["10"]));
    expect(await fetchSeedTracks("10")).toEqual([]);
    expect(call).toHaveBeenCalledTimes(1);
  });
  it("账号切换或离开期间作废，已发摘要不会再触发详情请求", async () => {
    let complete!: (value: ReturnType<typeof summary>) => void;
    call.mockReturnValueOnce(
      new Promise((resolve) => {
        complete = resolve;
      }),
    );
    const controller = new AbortController();
    const pending = fetchSeedTracks("10", controller.signal);
    controller.abort();
    complete(summary(["12"]));
    expect(await pending).toEqual([]);
    expect(call).toHaveBeenCalledTimes(1);
  });
  it("详情接口业务失败不伪装成没有相似歌曲", async () => {
    call.mockResolvedValueOnce(summary(["12"])).mockResolvedValueOnce({ code: 500 });
    await expect(fetchSeedTracks("10")).rejects.toThrow();
  });
});

describe("首页专属歌单归一化", () => {
  it("按原排名移除同 ID 重复、非法 ID 和雷达，补足到 12 条", async () => {
    call.mockResolvedValueOnce({
      code: 200,
      recommend: [
        { id: "1", name: "雷达" },
        { id: "0", name: "无效" },
        { id: 2, name: "第一条" },
        { id: "2", name: "重复项" },
        ...Array.from({ length: 20 }, (_, index) => ({ id: index + 3, name: `歌单 ${index}` })),
      ],
    });
    const result = await fetchRecommendPlaylists(true);
    expect(call.mock.calls).toEqual([["recommend_resource", undefined]]);
    expect(result).toHaveLength(12);
    expect(result.map((item) => item.id)).toEqual(
      Array.from({ length: 12 }, (_, index) => String(index + 2)),
    );
    expect(result[0].title).toBe("第一条");
  });
  it("游客读取通用推荐，成功空数据与业务失败有区别", async () => {
    call
      .mockResolvedValueOnce({ code: 200, result: [] })
      .mockResolvedValueOnce({ code: 500 })
      .mockResolvedValueOnce({ code: 200 });
    expect(await fetchRecommendPlaylists(false)).toEqual([]);
    expect(call).toHaveBeenCalledWith("personalized", { limit: 20 });
    await expect(fetchRecommendPlaylists(true)).rejects.toThrow();
    await expect(fetchRecommendPlaylists(true)).rejects.toThrow();
  });
});
