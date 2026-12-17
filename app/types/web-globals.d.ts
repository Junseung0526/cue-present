// i18n.js·vendor/qrcode.js가 일반 <script>로 심는 전역(웹 타입 검사용)
declare function tr(k: string, v?: Record<string, unknown>): string;
declare function lang(): string;
declare function setLang(l: string): void;
declare function qrcode(type: number, level: string): any;
