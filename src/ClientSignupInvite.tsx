import { useState } from "react";
import "./ClientInviteModal.css";

export default function ClientSignupInvite({ isChinese }: { isChinese: boolean }) {
  const t = (en: string, zh: string) => isChinese ? zh : en;
  const [image, setImage] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function generateInvite() {
    setBusy(true);
    setFailed(false);
    try {
      const response = await fetch("/api/clientInvite", { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data.image) throw new Error("Invite unavailable");
      setImage(data.image);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="clientInviteSection" aria-label={t("WeChat signup invitation", "微信注册邀请")}>
      {image ? (
        <>
          <img className="clientInviteImage" src={image} alt={t("WeChat signup QR code", "微信注册二维码")} />
          <p className="clientInviteHint">
            {t("Send the image privately in WeChat. The recipient can long-press it and register for free. The invitation can be claimed by one account and expires in 30 days.",
              "请在微信私聊中发送图片。对方长按识别后即可免费注册。邀请码仅限一个账号使用，30 天后过期。")}
          </p>
          <div className="clientInviteActions">
            <a href={image} download="nxlimit-wechat-signup.jpg">{t("Save image", "保存图片")}</a>
            <button type="button" onClick={() => void generateInvite()} disabled={busy}>
              {busy ? t("Generating…", "生成中…") : t("Generate another", "生成新邀请码")}
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="outlineButton" onClick={() => void generateInvite()} disabled={busy}>
          {busy ? t("Generating…", "生成中…") : t("Generate free WeChat signup QR", "生成免费微信注册二维码")}
        </button>
      )}
      {failed && <p className="clientInviteError" role="alert">{t("Could not generate the invitation. Try again.", "无法生成邀请码，请重试。")}</p>}
    </section>
  );
}
