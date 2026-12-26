import mapshaper from "mapshaper";

type Ring = [number, number][];

/** 湖として正しく空いている穴(カスピ海)の中の1点 */
const CASPIAN: [number, number] = [50.5, 42];

/** 全部の国を合わせたときに残る陸地の穴。領有が争われ、元データでどの国にも入っていない場所 */
export async function landHoles(geojson: string): Promise<Ring[]> {
  const out = await mapshaper.applyCommands("-i world.json -dissolve2 -o out.json format=geojson", { "world.json": geojson });
  const parsed = JSON.parse(Buffer.from(out["out.json"]).toString());
  const geometry = parsed.geometries?.[0] ?? parsed.features[0].geometry;
  const polygons: Ring[][] = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons.flatMap((p) => p.slice(1)).filter((ring) => {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    return !(Math.min(...xs) < CASPIAN[0] && Math.max(...xs) > CASPIAN[0] && Math.min(...ys) < CASPIAN[1] && Math.max(...ys) > CASPIAN[1]);
  });
}
