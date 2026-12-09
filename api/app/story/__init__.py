"""Story 영상·글: 운영자가 사이트 화면에서 영상 파일을 올리거나 YouTube 주소를 넣고, 영상마다 설명을 쓴다 (ADR-0021).

    models.py   테이블 (story_*)
    service.py  폴더, 응답 모양, YouTube 주소 읽기, 영상 형식 확인·길이 읽기, 정리
    router.py   /api/story/ 엔드포인트 (영상)
    posts.py    /api/story/ 엔드포인트 (글: 손글씨 글꼴 파일인 서체와, 그 서체로 보이는 글. ADR-0024)

올리고 고치는 사람은 운영자(JOHNNYSTUDIO_STORE_ADMINS)뿐이다. 회원이 올리는 길은 없다.
YouTube 는 영상 ID 만 저장한다. 서버는 YouTube 에 아무것도 묻지 않는다 (제목·설명은 운영자가 쓴다).
"""
