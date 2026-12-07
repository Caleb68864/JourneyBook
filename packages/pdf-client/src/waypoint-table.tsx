import { Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { brand } from "@journeybook/ui";

/** Caller supplied stop labels and coordinates for the printable atlas appendix. */
export interface WaypointTable {
  title: string;
  rows: { label: string; name: string; usng: string }[];
}

const styles = StyleSheet.create({
  page: { fontFamily: "Helvetica", fontSize: 9, color: brand.ink, padding: 54 },
  neatline: { flexGrow: 1, borderWidth: 0.5, borderColor: brand.bark, padding: 18 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", height: 24, flexShrink: 0 },
  title: { fontSize: 11, fontFamily: "Helvetica-Bold", color: brand.forest },
  id: { fontSize: 16, fontFamily: "Helvetica-Bold", color: brand.forest },
  heading: { fontSize: 11, fontFamily: "Helvetica-Bold", color: brand.forest, marginTop: 8, marginBottom: 6 },
  intro: { fontSize: 8, marginBottom: 8 },
  head: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: brand.ink, paddingBottom: 3 },
  headText: { fontSize: 7, fontFamily: "Helvetica-Bold", color: brand.bark },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: brand.bark, paddingVertical: 6, alignItems: "flex-end" },
  label: { width: 70, fontSize: 8 },
  name: { width: 250, fontSize: 8 },
  usng: { flexGrow: 1, fontSize: 8 },
  closing: { fontSize: 7, color: brand.bark, marginTop: 10 },
});

const clampName = (name: string) => name.length > 30 ? `${name.slice(0, 27)}...` : name;

/** Prints supplied stop coordinates after the maps without changing map furniture. */
export function WaypointTablePages({ bookTitle, table }: { bookTitle: string; table: WaypointTable }) {
  return (
    <Page size="LETTER" orientation="portrait" style={styles.page}>
      <View style={styles.neatline}>
        <View style={styles.header}>
          <Text style={styles.title}>{bookTitle}</Text>
          <Text style={styles.id}>WAYPOINTS</Text>
        </View>
        <Text style={styles.heading}>{table.title}</Text>
        <Text style={styles.intro}>Each stop&apos;s place on the map grid. Read the numbers right first, then up.</Text>
        <View style={styles.head} fixed>
          <Text style={[styles.label, styles.headText]}>Stop</Text>
          <Text style={[styles.name, styles.headText]}>Name</Text>
          <Text style={[styles.usng, styles.headText]}>USNG</Text>
        </View>
        {table.rows.map((row, index) => (
          <View key={`${row.label}-${index}`} style={styles.row} wrap={false}>
            <Text style={styles.label}>{row.label}</Text>
            <Text style={styles.name}>{clampName(row.name)}</Text>
            <Text style={styles.usng}>{row.usng}</Text>
          </View>
        ))}
        <Text style={styles.closing}>USNG coordinates are to the nearest metre.</Text>
      </View>
    </Page>
  );
}
