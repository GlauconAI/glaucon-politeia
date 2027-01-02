import Image from "next/image";

import type { PodcastShow } from "@/lib/podcast/xiaoyuzhou";
import { XIAOYUZHOU_PODCAST_URL } from "@/lib/podcast/xiaoyuzhou";

const fallbackPodcast: PodcastShow = {
  author: "GlauconAI",
  brief: "AI Driven Everything!",
  description:
    "A Chinese podcast about learning AI with AI: prompts, context, agents, workflows, and the systems that turn thought into action.",
  episodeCount: null,
  episodes: [],
  externalUrl: XIAOYUZHOU_PODCAST_URL,
  imageUrl: null,
  subscriptionCount: null,
  title: "Agora Intelligence",
};

function formatCount(count: number | null, singular: string, plural: string) {
  if (count === null) {
    return null;
  }

  return `${count} ${count === 1 ? singular : plural}`;
}

function formatDuration(seconds: number | null) {
  if (!seconds) {
    return null;
  }

  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, "0")}`;
}

function formatPublishedDate(value: string | null) {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toLocaleDateString("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Vancouver",
    year: "numeric",
  });
}

export function ProductShowcase({ podcast, showCasting = false, showGo = false }: { podcast: PodcastShow | null; showCasting?: boolean; showGo?: boolean }) {
  // Full navigation: the standalone HTML route is not a React page.
  const documentUrl = "/products/casting/index.html";
  const show = podcast ?? fallbackPodcast;
  const episodeCount = formatCount(show.episodeCount, "episode", "episodes");
  const subscriptionCount = formatCount(show.subscriptionCount, "subscriber", "subscribers");
  const latestEpisodes = show.episodes.slice(0, 5);

  return (
    <section className="products-showcase" aria-label="Products showcase">
      <div className="products-showcase-heading">
        <p className="eyebrow">~/products</p>
        <h1>Products</h1>
        <p>
          Active product bets and media surfaces: early childhood AI literacy, agent-era learning,
          and the notes that shape them.
        </p>
      </div>

      <div className="product-rail" aria-label="Product panels">
        {showCasting && (
          <a className="product-panel product-panel-casting" href={documentUrl}>
            <div className="product-panel-copy">
              <div className="product-panel-kicker"><span>Private</span><span>仅本人可见</span></div>
              <p className="eyebrow">Casting Lab</p>
              <h2>互动影游选角</h2>
              <p className="product-tagline">为西方奇幻故事挑选角色</p>
              <p>浏览人物定妆照，播放试镜片段，对比不同演员的角色表现。</p>
              <span className="button-primary">进入选角室 →</span>
            </div>
            <div className="product-visual" aria-hidden="true">
              <svg viewBox="0 0 200 240" fill="none" stroke="#f1d7a2" strokeWidth="2">
                <rect width="200" height="240" rx="12" fill="#211934" stroke="none" />
                <path d="M20 222V98Q20 53 100 14Q180 53 180 98V222Z" />
                <path d="M30 211V99Q30 58 100 26Q170 58 170 99V211Z" opacity=".5" />
                <circle cx="100" cy="128" r="52" fill="#463164" />
                <path d="M85 103L125 128L85 153Z M100 39l4 12 12 4-12 4-4 12-4-12-12-4 12-4Z" fill="#f1d7a2" />
                <path d="M61 194h78M44 69v12m-6-6h12m106-6v12m-6-6h12" />
              </svg>
            </div>
          </a>
        )}
        <article className="product-panel product-panel-wenya" aria-label="问芽 AI">
          <div className="product-visual product-visual-wenya">
            <Image
              src="/products/wenya-logo-symbol.jpg"
              alt="问芽 AI icon"
              width={260}
              height={260}
              priority
            />
            <div className="product-loop" aria-label="Wenya AI creation loop">
              <span>Ask</span>
              <span>Choose</span>
              <span>Revise</span>
              <span>Protect</span>
              <span>Share</span>
            </div>
          </div>
          <div className="product-panel-copy">
            <div className="product-panel-kicker">
              <span>Active concept</span>
              <span>Age 2-4</span>
            </div>
            <p className="eyebrow">AI picture book studio</p>
            <h2>问芽 AI</h2>
            <p className="product-tagline">让孩子学会和 AI 一起思考</p>
            <p className="product-positioning">专为 AI 时代的孩子设计</p>
            <p>
              用三本分龄绘本，让孩子在成人陪伴下把动作、怪句子和自造规则变成自己的小作品，
              并学会选择、修改、检查和保护秘密。
            </p>
            <div className="product-meta-grid">
              <span>First-stage concept validation</span>
              <span>Picture book series</span>
              <span>Current focus: age 3 story</span>
              <span>Parent-child co-creation</span>
            </div>
          </div>
        </article>

        {showGo && (
          <a href="/products/go" className="product-panel product-panel-go" aria-label="进入棋室 · 小目低挂">
            <div className="product-panel-copy">
              <div className="product-panel-kicker"><span>Amou</span><span>互动围棋</span></div>
              <p className="eyebrow">Go Studio</p>
              <h2>棋室</h2>
              <p className="product-tagline">从一手棋，看懂一种选择</p>
              <p>小目低挂，白棋该长还是扳？跟着幻影棋子试一遍，再藏起提示，和 AI 下盘棋。</p>
              <span className="button-primary">进入棋室 →</span>
            </div>
            <div className="product-visual" aria-hidden="true">
              <svg viewBox="0 0 200 220">
                <rect width="200" height="220" rx="12" fill="#ebc38c" />
                {Array.from({ length: 8 },(_,i)=> <path key={i} stroke="#866138" strokeWidth="0.9" d={`M0 ${25+25*i}H175 M${175-i*25} 25V220`} />)}
                <circle cx="100" cy="100" r="3" fill="#533820" />
                <circle cx="125" cy="75" r="12" fill="#182822" />
                <circle cx="150" cy="125" r="12" fill="#fffef6" />
                <circle cx="100" cy="100" r="12" fill="#182822" />
                <circle cx="150" cy="200" r="12" stroke="#205645" strokeDasharray="3 2" fill="#ffffff88" />
              </svg>
            </div>
          </a>
        )}
        <article className="product-panel product-panel-podcast" aria-label="Agora Intelligence Podcast">
          <div className="product-panel-copy">
            <div className="product-panel-kicker">
              <span>Podcast</span>
              <span>Synced hourly</span>
            </div>
            <p className="eyebrow">Agora Intelligence Podcast</p>
            <h2>{show.title}</h2>
            <p className="product-tagline">{show.brief}</p>
            <p>{show.description}</p>
            <div className="product-meta-grid">
              <span>{show.author}</span>
              {episodeCount ? <span>{episodeCount}</span> : null}
              {subscriptionCount ? <span>{subscriptionCount}</span> : null}
            </div>
            <div className="product-actions">
              <a className="button-primary" href={show.externalUrl} target="_blank" rel="noreferrer">
                Subscribe
              </a>
              <a className="button-secondary" href={show.externalUrl} target="_blank" rel="noreferrer">
                Open in Xiaoyuzhou
              </a>
            </div>
          </div>
          <div className="product-visual product-visual-podcast">
            <div className="product-cover" aria-hidden="true">
              {show.imageUrl ? (
                <Image src={show.imageUrl} alt="" width={150} height={150} unoptimized />
              ) : (
                <span>AI</span>
              )}
            </div>
            <div className="product-episodes" aria-label="Latest podcast episodes">
              <div className="product-episodes-heading">
                <span>Latest episodes</span>
                <small>Xiaoyuzhou</small>
              </div>
              {latestEpisodes.length ? (
                latestEpisodes.map((episode) => (
                  <a
                    key={episode.id}
                    className="product-episode"
                    href={episode.url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <strong>{episode.title}</strong>
                    <span>
                      {[formatPublishedDate(episode.publishedAt), formatDuration(episode.durationSeconds)]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </a>
                ))
              ) : (
                <p className="empty-text">Latest episodes are temporarily unavailable.</p>
              )}
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
