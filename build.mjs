import { readFile, readdir, rm, mkdir, cp, writeFile } from "fs/promises";
import { Marked } from "marked";
import { bundledLanguages, createHighlighter } from "shiki";
import monkeyc from "./monkeyc.json" with { "type": "json" };

const marked = new Marked();

const highlighter = await createHighlighter({
    themes: ["github-dark-default"],
    langs: Object.keys(bundledLanguages),
});
await highlighter.loadLanguage(monkeyc)

marked.use({
    renderer: {
        code(token) {
            return highlighter.codeToHtml(token.text, {
                lang: token.lang ?? "text",
                theme: "github-dark-default",
            });
        },
        codespan(token) {
            if (token.text.startsWith("lang:")) {
                return `<code style="background-color: #0d1117">${highlighter.codeToHtml(token.text.substring(token.text.indexOf(":lang;") + 6), {
                    lang: token.text.substring(5, token.text.indexOf(":lang;")),
                    theme: "github-dark-default",
                    structure: 'inline'
                })}</code>`;
            }

            return false;
        },
        heading({ tokens, depth }) {
            const text = this.parser.parseInline(tokens);
            const escapedText = text.toLowerCase().replace(/[^\w]+/g, '-');
        
            return `<h${depth} id="${escapedText}">${text}</h${depth}>`;
        }
    },
});
const BASE = "/blog/";

await rm("out", {
    recursive: true,
    force: true,
});

await mkdir("out/post", {
    recursive: true,
});

await cp("static", "out/static", {
    recursive: true,
});

const mainTemplate = await readFile("template/template.php", {
    encoding: "utf8",
});
const postTemplate = await readFile("template/post.php", { encoding: "utf8" });
const indexTemplate = await readFile("template/index.php", { encoding: "utf8" });
const postCardTemplate = await readFile("template/postcard.php", { encoding: "utf8" });

const files = await readdir("posts/");

const POST_METADATA_BEGIN = "<!--post_metadata";
const POST_METADATA_END = "/post_metadata-->";

const frontpagePosts = [];

for (const filename of files) {
    let template = mainTemplate.replace("{{content}}", postTemplate);

    const slug = filename.substring(
        filename.indexOf("-") + 1,
        filename.lastIndexOf(".md"),
    );
    const fileContents = await readFile(`posts/${filename}`, {
        encoding: "utf8",
    });
    const metadata = JSON.parse(
        fileContents.substring(
            fileContents.indexOf(POST_METADATA_BEGIN) +
                POST_METADATA_BEGIN.length,
            fileContents.indexOf(POST_METADATA_END),
        ),
    );

    const d = new Date(
        metadata.date[0],
        metadata.date[1] - 1,
        metadata.date[2],
    )

    const date = d.toLocaleDateString("en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
    });

    frontpagePosts.push({
        title: metadata.title,
        excerpt: metadata.excerpt,
        image: metadata.image,
        slug,
        date_string: date,
        timestamp: d.getTime()
    })

    const markdown = fileContents.substring(
        fileContents.indexOf(POST_METADATA_END) + POST_METADATA_END.length,
    );
    const html = marked.parse(
        markdown.replaceAll("{{static_url}}", BASE + "static"),
    );

    template = template.replaceAll(
        "{{title}}",
        `${metadata.title} / Blog | DubsterDev`,
    );
    template = template.replaceAll("{{post_title}}", metadata.title);
    template = template.replaceAll(
        "{{image}}",
        BASE + "static/" + metadata.image,
    );
    template = template.replaceAll("{{description}}", metadata.excerpt);
    template = template.replaceAll("{{date}}", date);
    template = template.replaceAll("{{post_content}}", html);

    await mkdir(`out/post/${slug}`);
    await writeFile(`out/post/${slug}/index.php`, template);
}

frontpagePosts.sort((a, b) => b.timestamp - a.timestamp);

let index = mainTemplate
    .replace("{{content}}", indexTemplate)
    .replace("{{title}}", "Blog | DubsterDev")
    .replace("{{image}}", "/assets/images/coolpeople.webp")
    .replace("{{description}}", "Cool blog posts for cool people");
let postCards = "";

for (const post of frontpagePosts) {
    postCards += postCardTemplate
        .replace("{{post_url}}", BASE + "post/" + post.slug)
        .replace("{{post_image}}", BASE + "static/" + post.image)
        .replace("{{post_title}}", post.title)
        .replace("{{post_description}}", post.excerpt)
        .replace("{{post_date}}", post.date_string);
}

index = index.replace("{{cards}}", postCards)

await writeFile(`out/index.php`, index);