import type { HelpArticle, HelpBlock, HelpModule } from "../../lib/help/types";
import HelpAskButton from "./HelpAskButton";

function BlockView({ block }: { block: HelpBlock }) {
  if (block.type === "p") {
    return <p className="text-sm leading-relaxed text-m-text">{block.text}</p>;
  }
  if (block.type === "ul") {
    return (
      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-m-text">
        {block.items.map(function (item) {
          return <li key={item}>{item}</li>;
        })}
      </ul>
    );
  }
  if (block.type === "ol") {
    return (
      <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-m-text">
        {block.items.map(function (item) {
          return <li key={item}>{item}</li>;
        })}
      </ol>
    );
  }
  if (block.type === "callout") {
    return (
      <div
        className={
          "rounded-lg border px-3 py-3 " +
          (block.tone === "tip"
            ? "border-m-accent/40 bg-m-accent/10"
            : "border-m-border bg-m-dark/50")
        }
      >
        {block.title ? (
          <p className="text-[11px] font-semibold uppercase tracking-wide text-m-accent">{block.title}</p>
        ) : null}
        <p className="mt-1 text-sm leading-relaxed text-m-text">{block.text}</p>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {block.items.map(function (item) {
        const predict = /forecast|prediction|stock out/i.test(item.prompt);
        return (
          <div key={item.title} className="rounded-lg border border-m-border bg-m-dark/40 px-3 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-semibold text-white">{item.title}</p>
              <HelpAskButton question={item.prompt} predict={predict}>
                Ask this
              </HelpAskButton>
            </div>
            <p className="mt-2 text-sm text-white">“{item.prompt}”</p>
            <p className="mt-1 text-sm text-m-text-muted">{item.why}</p>
          </div>
        );
      })}
    </div>
  );
}

export default function HelpArticleView({
  module,
  article,
}: {
  module: HelpModule;
  article: HelpArticle;
}) {
  return (
    <article className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-m-accent">{module.name}</p>
      <h2 className="mt-1 text-xl font-semibold text-white">{article.title}</h2>
      <p className="mt-2 text-sm leading-relaxed text-m-text-muted">{article.summary}</p>
      {article.featured ? (
        <div className="mt-4">
          <HelpAskButton>Open Ask Mike</HelpAskButton>
        </div>
      ) : null}
      {article.sections.length > 3 ? (
        <nav className="mt-5 rounded-lg border border-m-border bg-m-card/60 px-3 py-3" aria-label="In this article">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">In this article</p>
          <ol className="mt-2 space-y-1">
            {article.sections.map(function (section) {
              return (
                <li key={section.id}>
                  <a href={"#" + section.id} className="text-sm text-m-accent hover:text-white">
                    {section.heading}
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}
      <div className="mt-6 space-y-8">
        {article.sections.map(function (section) {
          return (
            <section key={section.id} id={section.id} className="scroll-mt-24">
              <h3 className="text-base font-semibold text-white">{section.heading}</h3>
              <div className="mt-3 space-y-3">
                {section.blocks.map(function (block, index) {
                  return <BlockView key={section.id + "-" + index} block={block} />;
                })}
              </div>
            </section>
          );
        })}
      </div>
    </article>
  );
}
