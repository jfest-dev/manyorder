package com.manyorder.api.email;

import java.util.List;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The shared email shell: header, title, summary, button, support line, and escaping. */
class EmailLayoutTest {

    private static final String SUPPORT = "support@manyorder.app";

    @Test
    void rendersTheSharedShellAndEscapesValues() {
        String html = EmailLayout.render(
                "Your store is active again",
                "Good news: your store is active again.",
                List.of(new EmailLayout.Row("Store", "Kiri <b>Brew</b>"),
                        new EmailLayout.Row("Reason", "")),
                "https://app.manyorder.app",
                SUPPORT);

        assertTrue(html.contains(">ManyOrder<"), "black header wordmark");
        assertTrue(html.contains("Your store is active again"), "title");
        assertTrue(html.contains("Open your dashboard"), "primary button");
        assertTrue(html.contains("https://app.manyorder.app"), "dashboard link");
        // The footer points at support, as a mailto link, and the old reply line is gone.
        assertTrue(html.contains("Questions? Contact support at"), "support line");
        assertTrue(html.contains("mailto:" + SUPPORT), "support mailto link");
        assertFalse(html.contains("Reply to this email"), "old reply line removed");
        // Values are escaped; a blank row is dropped.
        assertTrue(html.contains("Kiri &lt;b&gt;Brew&lt;/b&gt;"), "store name escaped");
        assertFalse(html.contains("<b>Brew</b>"), "no raw markup from a value");
        assertFalse(html.contains(">Reason<"), "blank summary row omitted");
    }

    @Test
    void render_omitsTheButton_whenNoDashboardUrl() {
        // The suspend notice passes a null url because a suspended owner cannot sign in.
        String suspended = EmailLayout.render(
                "Your store has been suspended",
                "Your store has been suspended and is no longer visible to customers.",
                List.of(new EmailLayout.Row("Store", "Kiri Brew")),
                null,
                SUPPORT);
        assertFalse(suspended.contains("Open your dashboard"), "no dashboard button when suspended");
        assertTrue(suspended.contains("Questions? Contact support at"), "support line still present");

        // A restoring notice keeps the button.
        String active = EmailLayout.render(
                "Your store is active again", "Good news.",
                List.of(new EmailLayout.Row("Store", "Kiri Brew")),
                "https://app.manyorder.app", SUPPORT);
        assertTrue(active.contains("Open your dashboard"), "button present when the owner can sign in");
    }

    @Test
    void render_keepsParagraphsAndLineBreaks_forAMultilineReminder() {
        String message = "Hi Ada,\n\n"
                + "Here is what to try:\n"
                + "1. Share your link.\n"
                + "2. Add a discount.\n\n"
                + "Warm regards,\nThe ManyOrder team";
        String html = EmailLayout.render("A nudge", message,
                List.of(new EmailLayout.Row("To", "Ada")),
                "https://app.manyorder.app", SUPPORT);

        // A blank line starts a new paragraph: greeting, the list block, and the sign-off are three.
        int paragraphs = (html.length() - html.replace("line-height:1.5;", "").length()) / "line-height:1.5;".length();
        assertTrue(paragraphs == 3, "a blank line starts a new paragraph (got " + paragraphs + ")");
        // Single newlines inside a block become line breaks, so list items and the sign-off stack.
        assertTrue(html.contains("1. Share your link.<br>2. Add a discount."), "list items stack on their own lines");
        assertTrue(html.contains("Warm regards,<br>The ManyOrder team"), "sign-off keeps its line break");
        // No raw newline is left inside a paragraph (where it would collapse to a space).
        assertFalse(html.contains("1. Share your link.\n2."), "no raw newline between list items");
    }

    @Test
    void render_rendersASingleLineIntroAsOneParagraph() {
        String html = EmailLayout.render("Title", "Just one line.", List.of(), "https://app.manyorder.app", SUPPORT);
        int paragraphs = (html.length() - html.replace("line-height:1.5;", "").length()) / "line-height:1.5;".length();
        assertTrue(paragraphs == 1, "a single-line intro is one paragraph (admin notices unchanged)");
        assertTrue(html.contains("Just one line."), "the intro text is present");
    }

    @Test
    void shell_usesTheGivenSupportAddress() {
        String html = EmailLayout.shell("Hello", "<p>Body</p>", "help@store.example");
        assertTrue(html.contains("mailto:help@store.example"), "configured support address in the footer");
    }

    @Test
    void shell_footerHasTheSingleReceivingLineWithNoDuplicatedBrand() {
        String html = EmailLayout.shell("Hello", "<p>Body</p>", "help@store.example");
        assertTrue(html.contains("You're receiving this because you have a store on ManyOrder."),
                "footer carries the exact receiving line");
        assertFalse(html.contains("ManyOrder. You're receiving"), "no duplicated brand before the line");
    }
}
