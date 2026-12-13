import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone.js";
import utc from "dayjs/plugin/utc.js";

const usage = '使い方: pnpm new:post <slug> ["記事タイトル"]';
const [slug, title, ...extraArgs] = process.argv.slice(2);

if (slug === "--help" && title === undefined) {
  process.stdout.write(`${usage}\n`);
} else if (
  !slug ||
  !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
  extraArgs.length
) {
  process.stderr.write(
    `${usage}\nslug には半角英小文字・数字・区切りのハイフンを使ってください。\n`
  );
  process.exitCode = 1;
} else {
  dayjs.extend(utc);
  dayjs.extend(timezone);

  const postPath = `src/content/posts/${slug}.mdx`;
  const templateUrl = new URL(
    "../src/content/posts/_template.mdx",
    import.meta.url
  );
  const postUrl = new URL(`../${postPath}`, import.meta.url);
  const values = {
    '"__TITLE__"': JSON.stringify(title?.trim() || "記事タイトル"),
    __PUB_DATETIME__: dayjs().tz("Asia/Tokyo").format("YYYY-MM-DDTHH:mm:ssZ"),
  };

  try {
    const template = await readFile(templateUrl, "utf8");
    const post = template.replace(
      /"__TITLE__"|__PUB_DATETIME__/g,
      key => values[key]
    );
    await writeFile(postUrl, post, { flag: "wx" });
    process.stdout.write(`${postPath} を作成しました。\n`);
  } catch (error) {
    const message =
      error.code === "EEXIST"
        ? `${postPath} はすでに存在します。`
        : `記事を作成できませんでした。${error.message}`;
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  }
}
