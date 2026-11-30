/**
 * Paraphrases that stay on the question's topic without copying rubric words.
 * Missing keywords may be uncertain. They must not be invalid when the answer
 * is fluent and task-shaped. Off-topic answers and dumps stay failed.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gradeAnswer, setTokenizer } from "./grader.js";
import { warmNodeTokenizer } from "./kuromoji-node.mjs";

const questions = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../data/questions.json"), "utf8"),
).questions;
const byId = new Map(questions.map((question) => [question.id, question]));

function grade(id, transcript) {
  const question = byId.get(id);
  assert.ok(question, id);
  return gradeAnswer({
    question,
    transcript,
    elapsedMs: Math.min(question.timing.answer_sec * 1000, 14000),
    answerLimitSec: question.timing.answer_sec,
    silence: { longPauses: 0, pauseMs: [] },
    fillers: [],
  });
}

const paraphrases = [
  ["intro", "Q1-05", "日本語の授業をしばらく受けています。文法をノートに写すのが日課です。"],
  ["intro", "Q1-06", "日曜日は朝ゆっくり起きて、午後は近所を歩き、友達と話します。"],
  ["intro", "Q1-16", "夜は体をほぐして、甘い飲み物を減らすようにしています。"],
  ["intro", "Q1-04", "今はオフィスで事務の仕事をしています。"],
  ["picture-fact", "Q2-01", "静かな部屋で若い人たちが本を開いて座っています。"],
  ["picture-fact", "Q2-09", "飛行機に乗る前の窓口で、かばんの重さが制限を上回って旅行者が慌てています。"],
  ["picture-fact", "Q2-05", "芝生の上で親子がシートを敷いて食べ物を分けています。"],
  ["dialogue", "Q3N-01", "今日は朝に作ったご飯を持ってきてるから、食堂はまたにしよう。"],
  ["dialogue", "Q3N-03", "中でいただきます。空いているテーブルはありますか。"],
  ["dialogue", "Q3N-14", "体がだるくて、せきが止まりません。先週末からです。"],
  ["explain", "Q4N-01", "起きるのが遅いので、果物と牛乳だけですませることが多いです。"],
  ["explain", "Q4N-06", "ドラマを見ながら聞き取りをして、分からない文型はノートにまとめています。"],
  ["explain", "Q4N-02", "朝は自転車で駅まで行き、そこから地下鉄に乗ります。短い時間で着きます。"],
  ["explain", "Q4N-10", "朝は天気予報を確認し、昼は友達に短い文を送り、夜は好きな曲を聴きます。"],
  ["opinion", "Q6-10", "親元を離れて暮らすと自分の時間は増えますが、食事の準備も掃除も全部自分です。お金もかかります。"],
  ["opinion", "Q6-04", "画面越しのやり取りが増えて、顔を合わせて話す機会は減ったと思います。便利な反面、気持ちがすれ違いやすいです。"],
  ["opinion", "Q6-01", "家で働くと移動が減って楽ですが、同僚と顔を合わせる機会が減るのが心配です。趣味の読書に気を取られる日もあります。その働き方には良い面があると考えます。"],
  ["speech-act", "Q3-01", "その日はシフトが入っていて出かけられないんだ。別の週末にまた声をかけてくれると嬉しい。"],
  ["speech-act", "Q3-08", "読み終えるのが遅れてしまって、本当に悪いと思ってます。来週の頭にはお手元に戻します。"],
  ["speech-act", "Q3-05", "友人の誕生日に渡す品を探しています。三千円くらいで喜ばれそうなものはありますか。"],
  ["three-questions", "Q4-03", "スポーツジムを始めたいです。最初に払うお金はいくらですか。インストラクターに動きを見てもらえますか。夜遅くまで開いていますか。"],
  ["three-questions", "Q4-01", "来月の旅行を考えています。一人あたりどのくらいかかりますか。朝ごはんは代金に入りますか。席はいつまでに押さえられますか。"],
  ["three-questions", "Q4-05", "日本語のクラスを検討しています。月にどのくらいの金額ですか。自分の力に合ったクラスはありますか。休んだ週の代わりはできますか。"],
  ["story", "Q5-01", "男性が甘いものの店でケーキを口にしました。支払う段になってサイフが見当たらず真っ青になりました。店員が携帯のアプリで会計できると教え、それで済ませて胸をなでおろしました。"],
  ["story", "Q5-07", "朝はよく晴れていたので傘を持たずに出かけました。途中で降り出して、近くの店でビニールの雨具を買いました。"],
  ["story", "Q5-04", "目覚ましに気づかず朝遅くなりました。あわてて家を出て、駅まで走り、なんとか始業に間に合いました。"],
];

test("paraphrased on-topic answers are not invalid", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  setTokenizer(tokenizer);
  const counts = {};
  try {
    for (const [type, id, transcript] of paraphrases) {
      counts[type] = (counts[type] || 0) + 1;
      const result = grade(id, transcript);
      assert.notEqual(result.validity, "invalid", `${type} ${id} ${result.validity} Lv${result.expected_level.level}: ${transcript}`);
      assert.ok(result.expected_level.level >= 2, `${id} Lv${result.expected_level.level}`);
    }
    for (const type of ["intro", "picture-fact", "dialogue", "explain", "opinion", "speech-act", "three-questions", "story"]) {
      assert.ok(counts[type] >= 3, `${type} needs 3 paraphrases, has ${counts[type] || 0}`);
    }
  } finally {
    setTokenizer(null);
  }
});

test("a passing hobby word does not invalidate an on-topic opinion", async () => {
  const tokenizer = await warmNodeTokenizer();
  setTokenizer(tokenizer);
  const base = "家で働くと移動が減って楽ですが、同僚と顔を合わせる機会が減るのが心配です。";
  const tail = "その働き方には良い面があると考えます。";
  try {
    const withHobby = grade("Q6-01", `${base}趣味の読書に気を取られる日もあります。${tail}`);
    const without = grade("Q6-01", `${base}新しい人と話す日もあります。${tail}`);
    assert.notEqual(withHobby.validity, "invalid");
    assert.notEqual(without.validity, "invalid");
    assert.ok(
      Math.abs(withHobby.expected_level.level - without.expected_level.level) <= 1,
      `hobby Lv${withHobby.expected_level.level} vs plain Lv${without.expected_level.level}`,
    );
  } finally {
    setTokenizer(null);
  }
});

test("off-topic answers, dumps, and Hangul stay failed", async () => {
  const tokenizer = await warmNodeTokenizer();
  setTokenizer(tokenizer);
  try {
    const weather = grade("Q6-01", "まず天気は晴れです。次に気温が高いです。したがって夏です。");
    assert.equal(weather.validity, "invalid");
    assert.equal(weather.breakdown.task, 0);

    const cafe = grade("Q2-01", "ここはカフェです。人がコーヒーを飲んでいます。");
    assert.equal(cafe.validity, "invalid");

    const season = grade("Q1-03", "春が一番好きです。");
    assert.equal(season.validity, "invalid");

    const soccer = grade("Q4N-06", "今日はとても天気がよく、公園で写真を撮って帰りました。");
    assert.equal(soccer.validity, "invalid");

    const classroom = grade("Q4-01", "教室はどこにありますか。先生の名前は何ですか。授業は何時からですか。");
    assert.equal(classroom.validity, "invalid");

    const listed = grade("Q1-01", "名前です。名前です。と申します。");
    assert.equal(listed.validity, "invalid");
    assert.equal(listed.breakdown.task, 0);

    const hangul = grade("Q1-01", "私は学生です。제 이름은 김철수입니다。会社員です。");
    assert.equal(hangul.validity, "invalid");
    assert.equal(hangul.total, 0);

    const stuffing = grade("Q4N-01", "パン コーヒー から パン コーヒー から");
    assert.equal(stuffing.validity, "ok");
    assert.equal(stuffing.breakdown.task, 35);
  } finally {
    setTokenizer(null);
  }
});

test("same-task wrong-question model answers stay at or under main", async () => {
  const tokenizer = await warmNodeTokenizer();
  assert.ok(tokenizer);
  setTokenizer(tokenizer);
  try {
    const groups = new Map();
    for (const question of questions) {
      const key = question.subtype ? `${question.task}/${question.subtype}` : question.task;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(question);
    }
    let probed = 0;
    let ok = 0;
    let uncertainHigh = 0;
    for (const list of groups.values()) {
      for (const target of list) {
        for (const donor of list) {
          if (donor.id === target.id) continue;
          for (const tier of ["standard", "advanced"]) {
            const text = donor.answers?.[tier]?.ja;
            if (!text) continue;
            const grade = gradeAnswer({
              question: target,
              transcript: text,
              elapsedMs: Math.max(1000, (text.length / 4.5) * 1000),
              answerLimitSec: target.timing.answer_sec,
              silence: { longPauses: 0, pauseMs: [] },
              fillers: [],
            });
            probed += 1;
            if (grade.validity === "ok") ok += 1;
            if (grade.validity === "uncertain" && grade.expected_level.level >= 5) uncertainHigh += 1;
          }
        }
      }
    }
    const okRate = probed ? ok / probed : 0;
    assert.ok(okRate <= 0.311, `same-task ok ${(okRate * 100).toFixed(2)}% (${ok}/${probed})`);
    assert.ok(uncertainHigh <= 762, `same-task uncertain Lv5+ ${uncertainHigh}`);
  } finally {
    setTokenizer(null);
  }
});

test("accepting a refusal, or plain speech to a clerk, stays uncertain at Lv4 or below", async () => {
  const tokenizer = await warmNodeTokenizer();
  setTokenizer(tokenizer);
  try {
    const accept = grade("Q3-11", "いいですね。ぜひご一緒します。楽しみにしております。何時頃がよろしいでしょうか。");
    assert.equal(accept.validity, "uncertain");
    assert.ok(accept.expected_level.level <= 4, `accept reached Lv${accept.expected_level.level}`);

    const casual = grade("Q3N-03", "ここで食べるよ。そっちの席でいい。");
    assert.notEqual(casual.validity, "ok");
    assert.ok(casual.expected_level.level <= 4, `casual clerk reached Lv${casual.expected_level.level}`);

    const friend = grade("Q3N-01", "うん、一緒に食堂へ行こう。");
    assert.equal(friend.validity, "ok");
  } finally {
    setTokenizer(null);
  }
});
