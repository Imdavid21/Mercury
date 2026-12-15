import { Mark } from "./mark";

/** The turning brand tile. */
export function Tile() {
  return (
    <div className="tile-sky relative flex h-full min-h-[280px] items-center justify-center overflow-hidden rounded-[18px] [perspective:900px]">
      <div
        className="tile-spin flex h-[168px] w-[168px] items-center justify-center rounded-[32px]"
        style={{
          background: "linear-gradient(135deg, #ffffff 0%, #c9ccf6 38%, #5b65dc 70%, #e4e1fa 100%)",
          boxShadow: "0 30px 80px rgba(0,0,0,0.45), inset 0 0 0 1px rgba(255,255,255,0.4)",
        }}
      >
        <Mark className="h-28 w-28" color="#0b1033" strokeWidth={2} />
      </div>
    </div>
  );
}
