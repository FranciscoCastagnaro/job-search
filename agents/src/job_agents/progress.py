"""How an agent says what it is doing, so a person can follow it."""


class Progress:
    """Writes it in the terminal. The worker has another one, which writes it in the database."""

    def stage(self, name: str) -> None:
        """A new part of the work starts: web, companies, sites, choose or read."""

    def now(self, text: str) -> None:
        """What it is doing at this moment. The next one replaces it."""

    def query(self, text: str) -> None:
        print(f"  Searching: {text}")

    def note(self, text: str) -> None:
        print(text)

    def problem(self, text: str) -> None:
        print(f"  ERROR {text}")
