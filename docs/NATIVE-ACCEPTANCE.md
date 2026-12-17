# Local acceptance checklist (perform after completing development)

1. Start Ollama and the existing Nexora desktop services. Rotate any owner token previously shared. Keep launcher console private.
2. Run native listener -SelfTest, then -Check. Confirm English desktop recognition and a local voice. Test wake, cancel, stop, and timeout. Make sure microphone is not open when session ends.
3. Enable AI and ask a known simple question. Confirm actual qwen2.5:3b inference and spoken answer; invalid token and unavailable service must fail honestly.
4. With no private information visible, enable vision, say describe screen and confirm. Compare with visible screen. Cancel a second capture. Do not accept model output as a command.
5. Start services with optional app launch enabled for the test, enable navigation, test local dashboard/accounts URLs and both approved app tickets; cancel one. No arbitrary app should open.
6. In a trusted room enable web and test a non-sensitive query, cancel another, and inspect the fixed public repository. Check that no credentials appear in search query.
7. Enable notes and dictate harmless text; confirm, verify one new file in VoiceNotes, read last note; cancel a second note and check no second file.
8. Choose a test project root; review markers and ask coding advice; verify no project source files were changed.
9. Run both workflows and daily briefing; stop one service and verify it reports unavailability, not success.
10. Minimize the native listener and close the browser; test wake and local health. Test Ctrl+C/close. Verify no persistent listener or startup entry. Browser-dependent operations still require dashboard service.
11. Repeat in your actual cooking/work environment. Measure recognition errors and responsiveness. No public stable release until these manual checks pass.
