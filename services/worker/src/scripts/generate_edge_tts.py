import asyncio
import sys
import edge_tts

async def main():
    if len(sys.argv) != 3:
        raise SystemExit(2)
    output_path, voice = sys.argv[1], sys.argv[2]
    text = sys.stdin.read()
    if not text.strip() or len(text) > 20000:
        raise SystemExit(3)
    communicate = edge_tts.Communicate(
        text,
        voice,
        rate="-5%",
        volume="+0%",
        pitch="-2Hz",
    )
    await communicate.save(output_path)

if __name__ == "__main__":
    asyncio.run(main())
