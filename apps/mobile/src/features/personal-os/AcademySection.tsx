import { useState } from "react";
import { View } from "react-native";

import { AppText as Text, AppTextInput as TextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { AcademyDiscover } from "./AcademyDiscover";
import { AcademyTutor } from "./AcademyTutor";
import { type Call, useData } from "./personalOs";
import { Segments } from "./Segments";
import { Card } from "./TodaySection";

interface Question {
  readonly id: string;
  readonly topic: string;
  readonly question: string;
  readonly options: ReadonlyArray<string>;
}

interface FlashCard {
  readonly id: string;
  readonly topic: string;
  readonly front: string;
  readonly back: string;
}

interface AcademyData {
  readonly progress: { readonly goal: number; readonly done: number; readonly streak: number };
  readonly cards: ReadonlyArray<FlashCard>;
  readonly exams: ReadonlyArray<{ readonly code: string }>;
  readonly due: ReadonlyArray<Question>;
}

function QuestionCard({ call, question }: { readonly call: Call; readonly question: Question }) {
  const [verdict, setVerdict] = useState("");

  const answer = async (choice: number) => {
    const result = await call<{ correct: boolean; answer: number; explanation: string }>(
      "academy/answer",
      { id: question.id, choice },
    );
    setVerdict(
      result === null
        ? "Cevap kaydedilemedi."
        : `${result.correct ? "Doğru." : `Yanlış, doğrusu ${String.fromCharCode(65 + result.answer)}.`} ${result.explanation}`,
    );
  };

  return (
    <View className="gap-2 py-2">
      <Text className="text-sm font-semibold">{question.question}</Text>
      {question.options.map((option, index) => (
        <Button
          key={option}
          size="compact"
          fullWidth
          label={`${String.fromCharCode(65 + index)}) ${option}`}
          disabled={verdict.startsWith("Doğru") || verdict.startsWith("Yanlış")}
          onPress={() => void answer(index)}
        />
      ))}
      {verdict ? <Text className="text-sm">{verdict}</Text> : null}
    </View>
  );
}

function Flashcard({
  call,
  cards,
  reload,
}: {
  readonly call: Call;
  readonly cards: ReadonlyArray<FlashCard>;
  readonly reload: () => Promise<void>;
}) {
  const [turned, setTurned] = useState("");
  const [sending, setSending] = useState(false);
  const card = cards[0];
  if (!card) {
    return <Text className="text-sm text-foreground-muted">Bekleyen kart yok.</Text>;
  }
  const back = turned === card.id;

  const review = async (knew: boolean) => {
    setSending(true);
    await call("academy/card/review", { id: card.id, knew });
    await reload();
    setSending(false);
  };

  return (
    <View className="gap-2">
      <Text className="text-xs text-foreground-muted">
        {card.topic} · {cards.length} kart bekliyor
      </Text>
      <Text className="py-6 text-center text-lg">{back ? card.back : card.front}</Text>
      {back ? (
        <>
          <Button
            tone="primary"
            label="Bildim"
            disabled={sending}
            onPress={() => void review(true)}
          />
          <Button label="Bilemedim" disabled={sending} onPress={() => void review(false)} />
        </>
      ) : (
        <Button label="Cevabı göster" onPress={() => setTurned(card.id)} />
      )}
    </View>
  );
}

export function AcademySection({ call }: { readonly call: Call }) {
  const academy = useData<AcademyData>(call, "academy");
  const [view, setView] = useState("study");
  const [talking, setTalking] = useState(false);
  const [chosen, setChosen] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const [quiz, setQuiz] = useState<ReadonlyArray<Question>>([]);
  const exams = academy.data?.exams ?? [];
  const exam = exams.find((entry) => entry.code === chosen)?.code ?? exams[0]?.code;
  const ready = exam !== undefined && topic.trim().length >= 2;

  const ask = async (kind: "lesson" | "quiz") => {
    setBusy(true);
    setText("");
    const body = { exam, topic: topic.trim() };
    if (kind === "lesson") {
      const result = await call<{ text: string }>("academy/lesson", { ...body, again: false });
      setText(result?.text ?? "Konu anlatılamadı.");
    } else {
      const result = await call<{ questions: ReadonlyArray<Question> }>("academy/quiz", {
        ...body,
        level: "orta",
      });
      if (result === null) setText("Soru hazırlanamadı.");
      else setQuiz(result.questions);
    }
    setBusy(false);
  };

  return (
    <>
      <Segments
        value={view}
        onChange={setView}
        options={[
          ["study", "Çalışma"],
          ["discover", "Keşfet"],
        ]}
      />
      {view === "discover" ? <AcademyDiscover call={call} /> : null}
      {view === "study" && academy.data ? (
        <Card title="Kartlar">
          <Text className="text-sm font-semibold">
            Bugün {academy.data.progress.done} / {academy.data.progress.goal} ·{" "}
            {academy.data.progress.streak} günlük seri
          </Text>
          <Flashcard call={call} cards={academy.data.cards} reload={academy.reload} />
        </Card>
      ) : null}
      {view === "study" ? (
        <Card title="Çalış">
          {exams.length === 0 ? (
            <Text className="text-sm text-foreground-muted">
              Sınavını bilgisayardaki Akademi sekmesinden seç.
            </Text>
          ) : (
            <>
              <View className="flex-row flex-wrap gap-2">
                {exams.map((entry) => (
                  <Button
                    key={entry.code}
                    size="compact"
                    tone={entry.code === exam ? "primary" : "secondary"}
                    label={entry.code}
                    onPress={() => setChosen(entry.code)}
                  />
                ))}
              </View>
              <TextInput accessibilityLabel="Konu" value={topic} onChangeText={setTopic} />
              <Button
                tone="primary"
                label="Konuyu anlat"
                loading={busy}
                disabled={!ready}
                onPress={() => void ask("lesson")}
              />
              <Button
                label="5 soru sor"
                loading={busy}
                disabled={!ready}
                onPress={() => void ask("quiz")}
              />
              <Button label="Öğretmenle konuş" disabled={!ready} onPress={() => setTalking(true)} />
              {text ? <Text className="text-sm">{text}</Text> : null}
            </>
          )}
        </Card>
      ) : null}
      {view === "study" && talking && ready ? (
        <AcademyTutor
          key={`${exam} ${topic.trim()}`}
          call={call}
          exam={exam}
          topic={topic.trim()}
        />
      ) : null}
      {view === "study" && quiz.length > 0 ? (
        <Card title="Test">
          {quiz.map((question) => (
            <QuestionCard key={question.id} call={call} question={question} />
          ))}
        </Card>
      ) : null}
      {view === "study" && academy.data && academy.data.due.length > 0 ? (
        <Card title="Tekrar zamanı gelenler">
          {academy.data.due.map((question) => (
            <QuestionCard key={question.id} call={call} question={question} />
          ))}
        </Card>
      ) : null}
    </>
  );
}
