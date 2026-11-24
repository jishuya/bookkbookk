export function parseApiPort(value: string | undefined): number {
  if (value === undefined || value.trim() === "") {
    throw new Error("API_PORT가 필요합니다. 프로젝트 루트의 .env.example을 .env로 복사하거나 API_PORT를 설정하세요.");
  }

  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new Error("API_PORT는 1~65535 사이의 정수여야 합니다.");
  }

  return port;
}
