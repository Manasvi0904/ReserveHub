import auditoriumImg from '../assets/resources/auditorium.jpg';
import classroomImg from '../assets/resources/classroom.jpg';
import conferenceRoomImg from '../assets/resources/conference-room.svg';
import equipmentImg from '../assets/resources/equipment.jpg';
import laboratoryImg from '../assets/resources/laboratory.jpg';
import meetingRoomImg from '../assets/resources/meeting-room.jpg';
import otherImg from '../assets/resources/other.jpg';
import seminarHallImg from '../assets/resources/seminar-hall.jpg';
import studyRoomImg from '../assets/resources/study-room.jpg';

export const RESOURCE_CATEGORY_OPTIONS = [
  { value: 'meeting-room', label: 'Meeting Room', image: meetingRoomImg, assetType: 'photo' },
  { value: 'conference-room', label: 'Conference Room', image: conferenceRoomImg, assetType: 'svg' },
  { value: 'study-room', label: 'Study Room (Placement Training)', image: studyRoomImg, assetType: 'photo' },
  { value: 'laboratory', label: 'Laboratory', image: laboratoryImg, assetType: 'photo' },
  { value: 'seminar-hall', label: 'Seminar Hall', image: seminarHallImg, assetType: 'photo' },
  { value: 'auditorium', label: 'Auditorium', image: auditoriumImg, assetType: 'photo' },
  { value: 'classroom', label: 'Classroom', image: classroomImg, assetType: 'photo' },
  { value: 'equipment', label: 'Equipment', image: equipmentImg, assetType: 'photo' },
  { value: 'other', label: 'Other Spaces', image: otherImg, assetType: 'photo' },
];

const CATEGORY_MAP = new Map(
  RESOURCE_CATEGORY_OPTIONS.map((item) => [item.value, item]),
);

export const getCategoryLabel = (category) =>
  CATEGORY_MAP.get(category)?.label || category || 'Resource';

export const getCategoryImage = (category) =>
  CATEGORY_MAP.get(category)?.image || otherImg;
