import { Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import { brand } from "@journeybook/ui";

/** Ready-to-print route leg details supplied by the trip planner. */
export interface LegTable {
  title: string;
  note: string;
  rows: { leg: string; from: string; to: string; roads: string; via: string; distance: string; pages: string }[];
}

/** Maximum number of rows kept on the single leg table page. */
export const MAX_LEG_TABLE_ROWS = 24;

const columns = [
  { key: "leg", label: "Leg", width: 26, max: 18 },
  { key: "from", label: "From", width: 65, max: 14 },
  { key: "to", label: "To", width: 65, max: 14 },
  { key: "roads", label: "Roads", width: 92, max: 27 },
  { key: "via", label: "Via", width: 96, max: 34 },
  { key: "distance", label: "About", width: 82, max: 24 },
  { key: "pages", label: "Pages", width: 45, max: 11 },
] as const;

const styles = StyleSheet.create({
  page: { fontFamily: "Helvetica", fontSize: 9, color: brand.ink, padding: 54 },
  neatline: { flexGrow: 1, borderWidth: 0.5, borderColor: brand.bark, padding: 18 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", height: 24, flexShrink: 0 },
  title: { fontSize: 11, fontFamily: "Helvetica-Bold", color: brand.forest },
  id: { fontSize: 16, fontFamily: "Helvetica-Bold", color: brand.forest },
  heading: { fontSize: 11, fontFamily: "Helvetica-Bold", color: brand.forest, marginTop: 8, marginBottom: 10 },
  head: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: brand.ink, paddingBottom: 3 },
  headText: { fontSize: 7, fontFamily: "Helvetica-Bold", color: brand.bark },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: brand.bark, paddingVertical: 5, alignItems: "flex-end" },
  cell: { fontSize: 7, flexShrink: 0 },
  note: { fontSize: 7, color: brand.bark, marginTop: 10 },
});

const clamp = (value: string, max: number) => value.length > max ? `${value.slice(0, max - 3)}...` : value;

/** Prints caller-prepared trip legs as one front-matter page. */
export function LegTablePage({ bookTitle, table }: { bookTitle: string; table: LegTable }) {
  const overflow = Math.max(0, table.rows.length - (MAX_LEG_TABLE_ROWS - 1));
  const rows = table.rows.length > MAX_LEG_TABLE_ROWS
    ? [...table.rows.slice(0, MAX_LEG_TABLE_ROWS - 1), { leg: `and ${overflow} more legs`, from: "", to: "", roads: "", via: "", distance: "", pages: "" }]
    : table.rows;
  return (
    <Page size="LETTER" orientation="portrait" style={styles.page} wrap={false}>
      <View style={styles.neatline}>
        <View style={styles.header}>
          <Text style={styles.title}>{bookTitle}</Text>
          <Text style={styles.id}>LEGS</Text>
        </View>
        <Text style={styles.heading}>{table.title}</Text>
        <View style={styles.head}>
          {columns.map((column) => <Text key={column.key} style={[styles.cell, styles.headText, { width: column.width }]}>{column.label}</Text>)}
        </View>
        {rows.map((row, index) => (
          <View key={`${row.leg}-${index}`} style={styles.row} wrap={false}>
            {columns.map((column) => <Text key={column.key} style={[styles.cell, { width: column.width }]}>{row.from === "" && row.to === "" && column.key !== "leg" ? "" : clamp(row[column.key], column.max)}</Text>)}
          </View>
        ))}
        <Text style={styles.note}>{table.note}</Text>
      </View>
    </Page>
  );
}
