import { Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { CHALLENGE_KEY_TITLE, type PageChallenge } from "@journeybook/atlas-core";
import { brand } from "@journeybook/ui";

const styles = StyleSheet.create({
  box: { height: 66, flexShrink: 0, borderTopWidth: 0.75, borderTopColor: brand.bark, paddingTop: 3 },
  boxHeading: { fontSize: 7, fontFamily: "Helvetica-Bold", color: brand.bark, letterSpacing: 1, marginBottom: 2 },
  task: { flexDirection: "row", alignItems: "flex-end", height: 13, flexShrink: 0 },
  prompt: { fontSize: 7, flexGrow: 1, flexShrink: 1 },
  answerLine: { width: 55, borderBottomWidth: 0.5, borderBottomColor: brand.bark, marginLeft: 5, marginBottom: 1 },
  page: { fontFamily: "Helvetica", fontSize: 9, color: brand.ink, padding: 54 },
  neatline: { flexGrow: 1, borderWidth: 0.5, borderColor: brand.bark, padding: 18 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", height: 24, flexShrink: 0 },
  title: { fontSize: 11, fontFamily: "Helvetica-Bold", color: brand.forest },
  id: { fontSize: 16, fontFamily: "Helvetica-Bold", color: brand.forest },
  heading: { fontSize: 11, fontFamily: "Helvetica-Bold", color: brand.forest, marginTop: 8, marginBottom: 6 },
  intro: { fontSize: 8, marginBottom: 10 },
  block: { marginBottom: 10 },
  leg: { fontSize: 9, fontFamily: "Helvetica-Bold", color: brand.ink, marginBottom: 3 },
  answer: { fontSize: 8, marginLeft: 10, marginBottom: 2 },
});

/** Prints each leg's questions inside the map page's scale-safe notes reservation. */
export function ChallengeBox({ challenge }: { challenge: PageChallenge }) {
  return (
    <View style={styles.box}>
      <Text style={[styles.boxHeading, { maxLines: 1, textOverflow: "ellipsis" }]}>
        EXPLORER CHALLENGE
      </Text>
      {challenge.tasks.map((task, index) => (
        <View key={`${task.kind}-${index}`} style={styles.task} wrap={false}>
          <Text style={[styles.prompt, { maxLines: 1, textOverflow: "ellipsis" }]}>{`${index + 1}. ${task.prompt}`}</Text>
          <View style={styles.answerLine} />
        </View>
      ))}
    </View>
  );
}

/** Appends the challenge answers after every other atlas appendix. */
export function ChallengeAnswerKeyPages({ title, level, pages }: { title: string; level: 1 | 2 | 3; pages: PageChallenge[] }) {
  const pagesPerSheet = 8;
  // Several levels in one book: say which level each leg is, and explain the grid only if a leg needs it.
  const mixed = new Set(pages.map((challenge) => challenge.level)).size > 1;
  const anyGrid = pages.some((challenge) => challenge.level === 3);
  const sheets = Array.from({ length: Math.ceil(pages.length / pagesPerSheet) }, (_, index) =>
    pages.slice(index * pagesPerSheet, (index + 1) * pagesPerSheet),
  );
  return (
    <>
      {sheets.map((sheet, sheetIndex) => (
        <Page key={sheetIndex} size="LETTER" orientation="portrait" style={styles.page}>
          <View style={styles.neatline}>
            <View style={styles.header}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.id}>ANSWER KEY</Text>
            </View>
            <Text style={styles.heading}>{CHALLENGE_KEY_TITLE}</Text>
            <Text style={styles.intro}>Check your answers here. Directions and distances only need to be close.</Text>
            {(mixed ? anyGrid : level === 3) ? <Text style={styles.intro}>A grid square is named by the numbers where the lines cross: right first, then up.</Text> : null}
            {sheet.map((challenge, pageIndex) => (
              <View key={`${challenge.from}-${challenge.to}-${pageIndex}`} style={styles.block} wrap={false}>
                <Text style={styles.leg}>{`From ${challenge.from} to ${challenge.to}${mixed ? ` (level ${challenge.level})` : ""}`}</Text>
                {challenge.tasks.map((task, index) => (
                  <Text key={`${task.kind}-${index}`} style={styles.answer}>{`${index + 1}. ${task.answer}`}</Text>
                ))}
              </View>
            ))}
          </View>
        </Page>
      ))}
    </>
  );
}
